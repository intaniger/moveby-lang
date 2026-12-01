# WebAssembly backend — one module per program

## Status — latest (2026-12-01)

`implemented`. All nine phases are built and gated, and the verification stage is closed. T8 and
T9 wait on the owner. The debt `D` on the board holds nine comprehension questions, one per phase.

**What shipped.** `src/wasm.ts`: `toWasm`, `loadWasm`, the host table and `mathModule`.
`src/math.ts`: the operation list, its interpreter, and `sinf`, `cosf`, `expf`, `powf`. The
`Sin`, `Cos`, `Exp` and `Pow` arms of `src/evaluate.ts` run the list. `Manifest.blocks` is new,
and `snapshots()` reports `{ index, values }`. `CLAUDE.md` §10 has the Numbers rule, surface `F`
names `src/math.ts`, and commitments 3, 5 and 6 state the wasm path. `README.md` has the layout
lines and the host contract. `docs/04-bytecode.md` and `docs/06-runtime.md` state the
definition. The tests are in `test/wasm.test.ts` (63), `test/compile.test.ts` (`math: the
definition`, 6) and `e2e/features/math.feature` (MATH-01..03, 14 scenarios). The one-off
proofs are in `test/proofs/`.

**Measured.**

| fact | value |
|------|-------|
| Node's wasm stack budget, Node 24.11 (`test/proofs/stack-budget.mjs`) | 497,176 bytes, 20 bytes of overhead per frame |
| the depth bound (half the budget) | 248,588 bytes |
| inputs of the large path of the reduction | 834,072,613 |
| inputs that recompute (`goto recompute`) | 167,772,586: one more term for 167,772,558, two for 28. Never more than two passes |
| the chop / the 24-bit break | the chop on every recompute, always back to `jz = 3` / never |
| the list against a port of musl, every large-path input | 0 differences |
| the largest error against `Math.*` in f64, 100,000 seeded samples | sin 0.5009, cos 0.5008, exp 0.5007, pow 0.5019 ulps |
| module size, release build | delta 551 B · interpolate 29,083 · oscillate 13,211 · projectile 5,354 · ramp 12,449 · scene 12,520 |
| every `f32` input of `sin`, `cos`, `exp` through the interpreter and the module (`test/proofs/math-exhaustive.mts`, log in `test/proofs/math-exhaustive.result.txt`) | 4,294,967,296 inputs per function, **0 differences**, no error, all 768 slices (2026-12-01). `src/math.ts` did not change during the run. `src/wasm.ts` did, for phase 9: a copy from before the run and the final file build byte-identical math modules for all three |

**Where the build diverged from the plan.**

- **Phase 7 was gated before one of its items was met.** The proof driver read the bits of
  the scaled input as an integer, not as a float, and reported that the recompute never fires.
  The list was built without a second pass. Phase 8 found it, fixed the driver, measured the
  counts above, and gave the list one second pass per term count (`MAX_K = 2`). The board
  records the correction.
- **The host table carries `countsOffset` in a debug build.** The table above names no way for
  the loader to find `counts[]`, and the loader cannot derive it: the memo and the math tables
  before it are sized by the code. One `u` follows `flags` when bit 0 is set.
- **`$mod` is a list too (`MODF` in `src/wasm.ts`).** It goes through the same encoder as the
  math functions. Ten steps of 28 bits remove the quotient with no loop. `evaluate` keeps
  JavaScript `%`, which gives the same bits.
- **The 2^32 run took about 50 core-hours, not the 30 estimated.** It ran for 8.54 h on six
  worker threads, outside the session's gate. The machine slept for part of that time.

**Settled by the owner:**

| decision | date |
|----------|------|
| `max`, `min` and `clamp` give NaN for a NaN input | 2026-10-25 |
| Only the delivery path loses its interpreter | 2026-10-25 |
| Each value is kept once, as in `instance-memory` | 2026-11-30 |
| The module is standalone. Its `sin`, `cos`, `exp` and `pow` are the language's definition, and `evaluate` runs the same algorithm | 2026-11-30 |
| `stats()` exists only in a debug build (OQ3) | 2026-12-01 |
| No export per leaf (OQ14) | 2026-12-01 |
| The answers to OQ1, OQ2, OQ4–OQ13 and OQ15–OQ18 (Architecture › The answers of 2026-12-01) | 2026-12-01 |
| `snapshots()` names a block by its file index on both paths, `evaluate` and wasm. No report holds a `file:line` (OQ18, amended the same day) | 2026-12-01 |
| The key is `index`: an entry is `{ index, values }` (OQ19) | 2026-12-01 |
| `Manifest.blocks` maps each block's index to its `file:line`. Phase 5 builds it (OQ20) | 2026-12-01 |
| Build every phase in one run, then the verification stage (executive order, R8) | 2026-12-01 |

**Not folded.** The owner proposed that the module becomes the single source of truth, and that
the whole `e2e/` suite runs on it. The suite now runs on it: on 2026-12-01 the owner ordered the
`e2e/` scenarios to run on the compiled module, and `npm run check` runs them on both backends
(`npm run test:e2e:wasm`, `e2e/support/backend.ts`). Two forks are still in discussion: what
happens to `evaluate`, and when `runtime/` retires.

## Summary

Today a compiled program is a TypeScript object. Nothing delivers it to a runtime. This plan adds
a second backend. `toWasm` translates the compiler's bytecode into one WebAssembly module per
program. The host writes a frame's state and calls `$fill` once. `$fill` runs every output leaf
whose inputs changed and stores each value in the module's memory. The host reads the values with
one copy. The engine compiles the module to native code. No interpreter runs on the delivery path.
The owner chose this path (option B) on 2026-10-25. The module has no imports, and it carries the
table a host needs, so one `.wasm` file is enough for any WebAssembly engine. Its `sin`, `cos`,
`exp` and `pow` define those functions for the language, and `evaluate` computes them with the
same algorithm.

**The accepted costs:** a module does not pass through `runtime/src/verify.rs`. A module is safe to
run only when our own compiler produced it. `evaluate` changes its four transcendentals, so their
last bits can move, and the Rust runtime keeps its own until a later plan. A host must not write
into `out[]`, the math tables or the memo flags. `toWasm` refuses a program whose costliest call
path is over a stack bound, and that bound is measured on Node only, so an engine with a smaller
stack can trap during a frame. The counting tests run a debug build, not the build a host ships.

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
function with no parameters. Each leaf carries its read-set, `reads` (`src/compile.ts:82`–`107`).
A host calls `init(bytecode, statics)` once (`src/evaluate.ts:113`). Then `draw(state)` gives one
record per frame: fields at the top level, objects as records with `$kind`, and `$args` for a
call kind (`src/evaluate.ts:331`–`356`). The instance also has `reset()`, `snapshots()` and
`stats()` (`src/evaluate.ts:77`–`97`).

### Facts about the compiler that this plan stands on

Line numbers in `src/compile.ts` are from the tree at `fdae529` (2026-11-30), re-pinned on
2026-12-01 with `fold` `implemented`. They move with the next change to the file.

- The input record is the state fields, then the static inputs, then one snapshot slot per
  `delta` field of each block. `stateArity` is the width of the whole record
  (`src/compile.ts:715`, `:1213`, `:1221`). `LoadState(i)` reads slot `i` of that record, in any
  function.
- `draw` steps each `delta` block before any leaf runs. It runs the block's condition function,
  copies the fields into the snapshot slots on a rising edge, and writes the slots into the
  record while the block is on (`src/evaluate.ts:153`–`175`). Each condition runs with a new,
  empty memo, and the leaves get one more new memo after the step (`src/evaluate.ts:156`–`162`,
  `:185`).
- The compiler emits jumps only through `emitBranch`, in one fixed shape: the condition,
  `JumpIfFalse → else`, the first arm, `Jump → join`, the second arm
  (`src/compile.ts:1725`). `if/then/else`, `WHEN` and `interpolate` all use it. A test pins the
  shape (`test/compile.test.ts:1075`).
- Every function ends with exactly one `Ret` (`src/compile.ts:1952`). A spring helper also ends
  with one `Ret` and has no jump (`src/compile.ts:315`–`335`).
- Stage 5b, the fold, changes the code between emit and link (`src/compile.ts:1151`–`1153`,
  `.claude/tasks/fold.md`). It removes a dead arm and the jumps around it. After the fold, a
  `Push` can hold `-0`, `NaN`, `Infinity` or `-Infinity` (`fold.md`, Context).
- The `emitBranch` shape holds after the fold. Measured 2026-12-01, with `fold` `implemented`:
  in every function of the six examples and of two probe programs, each jump is in the shape,
  each arm leaves one value, and one `Ret` ends the function. `toWasm` refuses any other shape,
  so phase 8's test over every example finds a later change.
- A frame slot holds a parameter or a `let` binding. Parameters come first
  (`src/compile.ts:1309`–`1312`).
- A leaf can call another leaf. That is how `tree_1.z` and a sibling read work. The call graph is
  acyclic (`CLAUDE.md` §10, commitment 5).
- `evaluate` computes each zero-argument call once per frame and then reads the stored value
  (D11, `src/evaluate.ts:512`–`521`). `draw` also gives a changed leaf the stored value of an
  unchanged leaf that it calls (`src/evaluate.ts:185`–`194`).
- In `draw`, a changed leaf always runs on its own turn, even when an earlier reader already
  ran it through a `Call`. That earlier entry counts as one `calls`, and the own turn as one
  `runs` (`src/evaluate.ts:195`–`203`, `:512`–`531`).

### Facts about WebAssembly that this plan stands on

- WebAssembly has an `f32` type with IEEE 754 arithmetic [WASM-NUM].
- WebAssembly has no instruction for `sin`, `cos`, `exp` or `pow` [WASM-BIN].
- An exported function's `length` is its parameter count [JS-API]. A missing argument arrives as
  `undefined`, which converts to NaN [JS-API]. Both were measured on Node 22.18.
- A custom section has a name and any bytes. An engine does not run or check it, and JavaScript
  reads it with `WebAssembly.Module.customSections` [WASM-BIN] [JS-API].

### One defect remains

| id | defect | where | effect |
|----|--------|-------|--------|
| D1 | `max`, `min`, `clamp` disagree on a NaN | `src/evaluate.ts:462`–`463`, `:481`–`487` against `runtime/src/eval.rs:388`–`422` | `max(sqrt(-1), 1)` gives NaN in `evaluate` and 1 in the Rust runtime. |

D2 and D3 were fixed on 2026-11-30, outside this plan. D16 was closed on 2026-11-30: `pow` of
±1 to a NaN or infinite power is `1` (`src/evaluate.ts:439`–`446`). D8 was repaired on 2026-11-30:
`draw` takes exactly the declared state fields (`src/evaluate.ts:142`).

## Decision

Add `toWasm(bytecode, options?): Uint8Array` and `loadWasm(bytes)` in a new file, `src/wasm.ts`,
and the language's `sin`, `cos`, `exp` and `pow` in a new file, `src/math.ts`. `toWasm`
translates the bytecode one instruction at a time, with no dependency. The module holds the input
record and one value per leaf in one fixed memory, steps the `delta` blocks, keeps a per-frame
memo, and skips a leaf whose inputs did not change. A custom section holds the host table, so
`loadWasm` needs nothing but the bytes. `loadWasm` returns `init`, and the instance has `draw`,
`reset` and `snapshots`, and `stats` in a debug build. The tests compare each frame with
`evaluate`, or with a fresh `init(…).draw` for a program with `delta`, bit for bit. On both paths,
`snapshots()` names each block by its file index, and no report holds a `file:line`.

Decision H (board, 2026-11-29) set the layout: memory for `fill`, an init export, one export per
leaf, module values in `f32`, and `$kind` and `$args` added by the host wrapper. The owner dropped
the export per leaf on 2026-12-01. On the same day the owner reopened fork I of the redesign for
the module: the module now carries a host table, without the `file:line` of each entry (OQ11).

The owner closed these forks (Architecture › The forks the owner closed, and › The answers of
2026-12-01):

- `max`, `min` and `clamp` give NaN when an input is NaN (2026-10-25).
- The module is standalone. It has no imports. Its `sin`, `cos`, `exp` and `pow` are the
  language's definition of those functions, and `evaluate` runs the same algorithm (2026-11-30).
- Only the delivery path loses its interpreter. `evaluate` and `runtime/` stay in this plan
  (2026-10-25).
- `stats()` exists only in a debug build of the module (2026-12-01, OQ3).
- The module has no export per leaf. A host calls `$fill` and reads `out[]` (2026-12-01, OQ14).
- Sixteen more answers, one per Open Question, on 2026-12-01 (the table in Architecture): OQ1,
  OQ2, OQ4–OQ13, OQ15–OQ18.
- `snapshots()` names a block by its file index on both paths, `evaluate` and wasm. No report
  holds a `file:line` (2026-12-01, OQ18). An entry is `{ index, values }` (OQ19).
- `Manifest.blocks` maps a block's index to its `file:line`. Phase 5 builds it (2026-12-01,
  OQ20). The module stays free of `file:line`: the manifest is the build's side of fork I.

No fork is open.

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
| **Own algorithm, which is the language's definition. `evaluate` runs it too** | **chosen** | The module is standalone. Every host gets the same bits, so the engine difference of `Math.sin` [ECMA-262] goes away. The tests keep exact equality. **Cost:** an algorithm to write and test. `evaluate` changes, and the last bits of today's results can move. `evaluate` is slower for these four functions. The module grows. The Rust runtime keeps `f32::sin` and its tolerance until a later plan. |
| Host imports (`Math.sin` and the others) | lost, 2026-11-30 | The module is not standalone. A host that is not JavaScript supplies four functions. Two JS engines can disagree in the last bit. |
| Own algorithm in the module only; `evaluate` keeps `Math.*` | lost | The tests need a tolerance, as the Rust comparison does. |
| `toWasm` can emit either | lost | Two code paths to test. |

**The algorithm uses only exact operations.** Both sides compute with `+ − × ÷`, conversions
between `f64` and `f32`, compares, `floor` and `trunc`, and integer operations on the bits. IEEE
754 defines each one exactly, and JavaScript [ECMA-262] and WebAssembly [WASM-NUM] follow it.
Neither has a fused multiply-add that could change a rounding. The TypeScript side calls no `Math`
function except `Math.fround`, `Math.floor`, `Math.trunc` and `Math.sqrt`, which ECMA-262 defines
exactly. **Cost:** the algorithm cannot lean on any other `Math` function.

**The scope of "no interpreter".** Only the delivery path loses its interpreter.

| option | verdict | reason |
|--------|---------|--------|
| **The delivery path only** | **chosen** | Each plan stays small enough to trace line by line. `evaluate` stays as the test reference and as a public export (`src/index.ts:22`–`32`). A follow-up plan retires `runtime/`. **Cost:** three implementations of the instruction set exist side by side until that plan lands. Phase 8 amends §10 so that the binding text covers both paths. |
| Also retire `runtime/` in this plan | lost | A larger plan. It rewrites §10 commitments 1, 2, 3, 5 and 6 and the test commands in the same change. |
| Also move `evaluate` out of the public API | lost | As above. A host also loses the fallback that runs without WebAssembly. |

**`stats()` (owner, 2026-12-01).** `toWasm(bytecode, { stats: true })` emits a debug build. It
holds `counts[0 … 3L)` in its memory, one `runs`, `skips` and `calls` word per leaf, and adds
one increment where a leaf runs, where it is skipped, and where a `Call` enters it without a
stored value. `loadWasm` gives `stats()` only on an instance of that build. The release build,
the default, has no counter instruction, no `counts[]` and no `stats()`.

| option | verdict | reason |
|--------|---------|--------|
| **A debug build** | **chosen** | The release build pays nothing per frame for the counts. **Cost:** the build that the counting tests run is not the build a host ships. A fault that only the release build has, in the code around a removed counter, is invisible to those tests. The release instance's type is `Instance` without `stats`. |
| No `stats()` on the wasm path | lost | The `memo.feature` and `harness.feature` totals (42 lines) cannot run against wasm. |
| Count in every build | lost | Every frame pays an increment per leaf, about 1,843 at the target scene's size (not measured). |
| One build, counting switched on at `$init` | lost | The owner picked the build. It kept one file at the cost of a branch at each counter. |

The counts equal `Instance.stats()` because the module copies three rules of `draw`: the memo is
new for each condition and for the leaf pass; a skipped leaf is in the memo before any leaf runs
(`e2e/features/memo.feature`, `@MEMO-11`); and a changed leaf runs on its own turn, even after a
reader ran it. `skips` can differ for a state value that changes below `f32` precision
(Architecture › Phase 9). No scenario in the suite has one: with state rounded to `f32` before
the change test, `npm run test:e2e` passed 1503 of 1503 (measured 2026-11-30, in a scratch copy).

**No export per leaf (owner, 2026-12-01).** The module exports `$memory`, `$init`, `$fill` and
`$reset`. None of them is named after an output.

| option | verdict | reason |
|--------|---------|--------|
| **No export per leaf** | **chosen** | One path produces a value: `$fill`. **Cost:** a host cannot read a value by name without the host table (OQ11). It drops part of Decision H and of moveby decision 57, whose record is in another repository. |
| An export per leaf that returns the value of the last `$fill` | lost | A second read path with its own tests. It gives a read by name without the table. |
| An export per leaf that runs the leaf on the current `in[]` | lost | It does not run the `delta` step. For `y = 0` with `WHEN s > 0 { y = delta s }`, after `draw(-1)` a run of the leaf alone on `s = 5` gives 5, and `draw(5)` gives 0 (measured 2026-12-01 on `evaluate`, not on wasm). It also asks the host to write `in[]`. |

Moveby decision 42 chose one `fill` call for each frame. Decision 57 put `fill` "beside the
per-function exports". Neither row says who calls those exports.

### The answers of 2026-12-01

The owner answered thirteen Open Questions in one message, OQ16 and OQ17 in a second, and OQ18,
OQ19 and OQ20 one at a time after that. Each answer below is the design from now on. The column
"cost carried" is what the plan accepts with it.

| question | answer | cost carried | options that lost |
|----------|--------|--------------|-------------------|
| OQ1: does `$fill` skip a leaf whose reads did not change? | **Yes, inside the module.** Phase 9. | The skip rule exists twice: `Instance.draw` and the module. Both are tested against an oracle that skips nothing. | Not in this plan. (In the wrapper: closed by OQ14.) |
| OQ2: is `out[]` the cache? | **Yes.** A skipped leaf keeps last frame's value in `out[]`. | The memory is exported. A host that writes into `out[]`, or keeps a view of it and changes it, makes each skipped leaf wrong, with no error. The host contract says `out[]` is read-only. | A private `cache[]` copied to `out[]` each frame: `L` stores per frame, `4·L` bytes. |
| OQ4: how does the module compute `Mod`? | **An exact remainder inside the module, `$mod`.** The module then adds `abs(b)` to a result below 0. | An unrolled exact `fmod` to write and then measure, like the 198,393 pairs of `mod-pi-tau`. No source here proves a sequence exact yet. | Refuse `%`. (A host import: closed by the standalone decision.) |
| OQ5: does the wasm path run a program that uses `delta`? | **Yes, and `$fill` steps the blocks.** Phase 5. | One more phase. The module holds history: one flag per block. `$init` clears it. | The wrapper steps the blocks; refuse a program with blocks. |
| OQ6: `reset()` and `snapshots()`? | **Both.** `$reset` clears the flags. `snapshots()` reads the flags and the snapshot slots through the memory view and names them from the host table. | One more export. The report rule of `src/evaluate.ts:210`–`231` moves into a helper that both paths use. | `reset()` only. |
| OQ7: a per-frame memo of zero-argument calls? | **Yes.** Phase 4. | A load and a branch at each such call, one store per function per frame to clear the flags, and memory for the flags. | No memo: the work grows with the call paths, and no ceiling stops it (D15). |
| OQ8: what does a state slot compare with? | **A private copy, `last[0 … n)`, of the state slots only.** Static and snapshot slots follow the `instance-memory` layout. | `4·n` bytes and `n` stores per frame. | `in[i]` itself: a host write into `in[]` could hide a change. |
| OQ9: which algorithm defines `sin`, `cos`, `exp` and `pow`? | **The `f32` functions of musl libc** [musl]. | A one-way door: a later change moves the last bits of every program that uses them. `expf` and `powf` use tables in memory that a host could overwrite, and unsigned 64-bit integer operations that TypeScript emulates. Huge `sin` and `cos` arguments go through `__rem_pio2_large`, whose `goto recompute` depends on the data. The result is not always the nearest `f32`, so another engine must copy this algorithm. The port keeps the MIT notice. | fdlibm's `f64` functions, rounded once; correctly rounded functions (CORE-MATH). |
| OQ10: one source, or two copies? | **One source.** `src/math.ts` writes each function once as a list of `f64`, `f32`, `i32` and `i64` operations. `evaluate` runs the list, and `toWasm` encodes it. | An operation set to design, with table loads, a select or a forward branch for special cases, and `i64` operations that TypeScript emulates. `evaluate` interprets the list, so its four transcendentals are slower. Each operation still has two implementations, so the tests pin each one. | Two hand-written copies; one copy in wasm that `evaluate` calls. |
| OQ11: does the module carry the table a host needs? | **Yes, in a custom section.** No `file:line` in it. `loadWasm(bytes)` needs no `Bytecode`. | It reopens the owner's fork I for the module. A format to define and version (OQ16). A host that is not JavaScript needs a reader. The module grows by the size of the table. | Two files, the `.wasm` and the table. |
| OQ12: does `toWasm` bound the call depth? | **Yes, a bound well above any depth the suite pins, measured on Node (OQ17).** Phase 4. The bound is on the stack cost of a path, not on its call count: Architecture › What `toWasm` refuses. | A number to measure and keep. A browser engine with a smaller stack can still trap (OQ17). A legal program above the bound is refused on the wasm path: a structural check of the kind the owner declined in D15, here to guard a real engine trap. | Proof B's 16 calls and 64 slots: it refuses a `@LIM-03`-shaped chain over state. No bound: a draw-time trap on some hosts. |
| OQ13: who reports a missing static input? | **The wrapper throws `InitError`** with code `static_input_missing`. `$init` only writes. | A raw `$init` call with a missing argument gets NaN in JavaScript. A host that is not JavaScript repeats the check from the host table. | `$init` returns the index of the first NaN argument. |
| OQ16: what format does the host table use? | **A binary form**: counts, lengths and slots as LEB128, strings as UTF-8, as the rest of the module is written (Architecture › The host table). | A format to specify and keep, and a reader to write in each host language. The plan ships one reader, in `loadWasm`. | JSON with a version field. |
| OQ17: which engines set the depth bound? | **Node (V8) only.** The bound is half the largest stack cost a module runs on Node. | A browser with a smaller stack, often JavaScriptCore (Safari), can trap during a frame on a program that `toWasm` accepted. The host contract names this. | The browsers that run moveby's page, plus Node. |
| OQ18: how does `snapshots()` name a block? | **By its file index, `when`, on both paths.** `evaluate` and wasm report the same entries. The index is absolute, and it does not change during a frame run (owner). No report holds a `file:line`. Phase 5. | `evaluate`'s report changes shape: a `file:line` becomes a number. Its readers change with it: two vitest tests, rows `DELTA-21` and `DELTA-24`, one handbook line, `delta.md`. No `e2e` step reads the report. | The file index on wasm only: the two reports differ, and a host that changes backend sees it. The table carries `at`: a `file:line` ships in the module. `loadWasm(bytes, { at })`: a second input to keep in step with the module. |
| OQ19: what is the key that holds a block's index? | **`index`.** An entry is `{ index, values }` on both paths. | The edits OQ18 already owes name the new key. No reader survives OQ18 unchanged, so the rename adds no break of its own. | Keep `at`, with a number: a number under a name that meant `file:line`. `when`: one word with the `Bytecode`, but a time-like word for a position. |
| OQ20: does the manifest map a block's index to its `file:line`, and where is it built? | **Yes: `Manifest.blocks` is `{ index, at }[]` in file order. This plan's phase 5 builds it.** | This plan's write-set gains `C`, a different surface, for one field of the manifest (`src/compile.ts:199`–`203`). The map lands in phase 5, and not before. Fork I′ of the redesign grows by one additive field. | A plan of its own: it could ship before phase 5, at the cost of one more plan. Not now: `Bytecode.blocks[k].at` is the map, and a host reads the `Bytecode` for it. |
| OQ15: is the language's math a plan of its own? | **No. It stays here, as phase 7.** | It cannot start before this plan's T3. Phase 7 collides with other plans on `F`, `A` and `D` at its time. | A plan of its own, `language-math`. |

### The module layout

```
 imports   none

 memory    one, exported as "$memory", fixed size, never grows
             byte 0           in[0 .. W)      the input record: state fields, static inputs,
                                              then snapshot slots (the delta step writes them)
             byte 4·W         out[0 .. L)     one f32 per leaf, in output-table order.
                                              It is also the cache: a skipped leaf keeps its value
             byte 4·(W + L)   module-private:
                              last[0 .. n)    the state slots of the frame before
                              on[0 .. B)      one i32 flag per delta block
                              memo            one i32 flag and one f32 value per zero-argument
                                              function, leaves included
                              tables          the math tables (data segment)
                              counts[0 .. 3L) the debug build only: runs, skips, calls per leaf.
                                              Last, so every other address is the same in both
                                              builds

 globals   $fresh   mut i32 = 1

 funcs     i               one per Bytecode.funcs[i]
           F               $init(t0 … t(k-1))   writes in[n … n+k), clears on[], sets $fresh = 1
           F + 1           $fill(s0 … s(n-1))   the frame: see What $fill does
           F + 2           $reset()             clears on[]
           F + 3 …         $sin $cos $exp $pow $mod: only those the program calls

 exports   "$memory", "$init", "$fill", "$reset"
           no export per leaf · no table · no start function

 custom    "moveby.host"   the host table, in the binary form below

 W = Bytecode.stateArity · n = state fields · k = static inputs
 s = snapshot slots (W = n + k + s; s = 0 for a program with no delta)
 L = leaf count · B = Bytecode.blocks.length · F = Bytecode.funcs.length
```

**The module has no imports.** Any engine instantiates it with an empty import object. The math
functions come after `$reset`, so the index of a program function is its index in `funcs`. A
program that calls no transcendental has no math function. **Cost:** a math function's index
depends on which of the others the program calls. Only `toWasm` reads those indices.

**Three regions are read-only for the host:** `out[]`, the memo and the math tables. A host that
writes into one of them changes later values, with no error. The module cannot stop it, because
the memory is exported and the module may not trap. The host contract says so (What a host still
needs, point 3). `in[]` and `last[]` are not on that list: a host write into `in[]` lasts until
the next `$fill`, because the change test reads `last[]`.

**The input record lives in memory.** Any function can read any slot, so every function needs the
record. `LoadState(i)` becomes `f32.load` at the constant address `4·i`. `$fill` and `$init` take
their values as parameters and store them. **Cost:** one store per field per call, and the module
keeps the last record between calls. No leaf can read an old state value, because `$fill`
overwrites every state slot before it runs a leaf.

- Globals for the record lost. `$fill` must store each output somewhere the host can read, so the
  module needs a memory anyway. One home for the record is simpler than globals plus memory.
- The host writes `in[]` itself, and `$fill` takes no parameters: lost. A host that is not
  JavaScript must then know the byte offsets. With parameters it needs only the field order,
  which the host table gives.

**The memory never grows.** `toWasm` sizes it from `W`, `L`, `B`, the memo, the tables and, in the
debug build, the counts, rounded up to whole 64 KiB pages. Every address in the module is a
compile-time constant below that size.

**No output name is an export name.** So an author can name an output `fill`, `init`, `reset` or
`memory` and meet no collision. `let` functions, spring helpers and leaves are all internal.

### The host table

The custom section `moveby.host` holds what a host needs and the code cannot hold:

- the names of the state fields and of the static inputs, in wire order;
- the byte offset of `out[]`, and the path of each leaf in `out[]` order;
- for each object, its `$kind`: a static input's slot, or a call name and its literal `$args`;
- for each `delta` block, its file index (`when`), and the name and snapshot slot of each field
  it names;
- a format version.

It holds no `file:line` of a declaration. The redesign's fork I gives those to the build alone, and
the owner kept that part when reopening fork I for the module (2026-12-01). `loadWasm(bytes)` reads
the section with `WebAssembly.Module.customSections` and refuses a module whose section is missing
or has an unknown version.

**The binary form (owner, 2026-12-01, OQ16).** It reuses the module's own encodings: `u` is an
unsigned LEB128, `str` is `u` bytes of UTF-8 after a `u` length, `f32` is four bytes, little-endian.

```
 table    = version:u  state:vec(str)  static:vec(str)  outOffset:u  leaves:vec(str)
            objects:vec(object)  blocks:vec(block)
 object   = name:str  firstLeaf:u  leafCount:u  kind
 kind     = 0x00 slot:u                          a name kind: a static input's slot
          | 0x01 name:str  args:vec(arg)         a call kind
 arg      = 0x00 f32  |  0x01 str
 block    = when:u  fields:vec(field)            the block's file index
 field    = name:str  snap:u
 vec(x)   = count:u, then count × x
```

`version` is `1`. A leaf's path is its field name, or `object.property`. `out[k]` is leaf `k`, at
`outOffset + 4·k`. **Cost:** a layout to keep in step with `loadWasm`'s reader. A phase 1 test
encodes and decodes every example's table and compares the two.

**A block's index is absolute (owner, 2026-12-01, OQ18).** `when` is the block's position among
the `delta` blocks of its source file. The compiler fixes it before it sorts the blocks by
dependency (`src/compile.ts:1113`–`1123` sorts; `:1227` keeps `when` as the file index).
`$fill` steps the blocks in table order, and `on[i]` follows the table. `snapshots()` reports
`when`, sorts by it, and never reports `i`. So the number a host reads for a block is the same on
every frame, whatever the table order and whatever other blocks are on. `evaluate` reports the
same index (OQ18, amended 2026-12-01), so the two paths give the same entries, `{ index,
values }` (OQ19). No report holds a `file:line`, and the module holds none. `BlockEntry.at`
stays on the `Bytecode`, on the build's side of fork I. Only the report drops the line.
**Cost:** `evaluate`'s report changes shape. A reader that compared `at` to a source line gets a
number now.

### The instruction mapping

| bytecode | WebAssembly |
|----------|-------------|
| `Push(v)` | `f32.const v`, written from the four bytes of `v` as an `f32` |
| `LoadState(i)` | `i32.const 0`, `f32.load offset=4·i` |
| `LoadLocal(i)`, `StoreLocal(i)` | `local.get i`, `local.set i` |
| `Add Sub Mul Div Neg` | `f32.add f32.sub f32.mul f32.div f32.neg` |
| `Lt Gt Le Ge Eq` | `f32.lt f32.gt f32.le f32.ge f32.eq`, then `f32.convert_i32_u` |
| `JumpIfFalse … Jump …` | `f32.const 0`, `f32.ne`, `if (result f32) … else … end` |
| `Call { target }`, `arity > 0` | `call (the index of target in funcs)` |
| `Call { target }`, `arity = 0` | the memo: if the flag is set, load the value; else call, store, set the flag |
| `Ret` | the final `end` of the function |
| `Abs Sqrt` | `f32.abs f32.sqrt` |
| `Max Min` | `f32.max f32.min` |
| `Clamp` | `f32.max` with `lo`, then `f32.min` with `hi`, as `x.max(lo).min(hi)` |
| `Sign Step Mix Select` | short sequences on scratch locals |
| `Sin Cos Exp` | `call $sin`, `call $cos`, `call $exp`: the module's own functions (phase 8) |
| `Pow` | `call $pow`, which holds the question-8 test (phase 8) |
| `Mod` | `call $mod`, the exact remainder, then `r < 0 → r + abs(b)` (phase 8) |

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
side both test this first, so every host gets the ruled value.

### What `$fill` does

```
$fill(s0 … s(n-1)):
    1  for each state slot i in 0 … n:                      one i32 local c_i per slot
           c_i = $fresh  OR  (bits(s_i) ≠ i32.load last[i])
           store s_i into in[i] and into last[i]
    2  for each delta block, in table order:                phase 5
           clear the memo flags;  run the block's condition
           on a rising edge, for each snapshot slot s of the block:
               c_s = $fresh  OR  (bits(field) ≠ i32.load in[s]);  store the field into in[s]
           on[b] = the condition is not 0
    3  clear the memo flags
       for each leaf k whose reads did not change:           phase 9
           copy out[k] into k's memo value and set its flag;  skips[k]++ in the debug build
    4  for each leaf k whose reads changed, in output-table order:
           out[k] = run leaf_k;  runs[k]++ in the debug build
    5  $fresh = 0
```

Static slots have no `c_i`: `$init` is their only writer, and it sets `$fresh`. A snapshot slot's
`c_s` is `$fresh` in a frame with no rising edge for its block.

A leaf has a memo value of its own, apart from `out[k]`. So a `Call` from a block condition in
step 2 never writes `out[]`. **Cost:** one word per leaf, and one copy per skipped leaf in each
frame.

**The memo follows `draw` exactly.** Each condition gets a cleared memo, and so does the leaf pass
(`src/evaluate.ts:156`–`162`, `:185`). A skipped leaf is in the memo before any leaf runs, so a
changed reader reads its value and does not enter it (`@MEMO-11`). A changed leaf runs on its own
turn even when a reader already entered it through a `Call`, and that own-turn run sets no memo
flag: in `draw` only a `Ret` back to a `Call` stores a value (`src/evaluate.ts:533`–`544`). In
`@MEMO-11`'s first frame, `a` runs on its turn and `b` then enters it once more, so `a` has one
`calls`. These rules keep the counts of the debug build equal to `stats()`. **Cost:** a changed
leaf that another changed leaf reads runs twice in that frame, as it does in `draw`.

**The work grows with the number of functions, not with the call paths.** Without the memo, a
function that two callers read, each read by two callers, runs four times, and each new level
doubles the count. With the memo, each zero-argument function runs at most once per frame from a
`Call`. No step ceiling exists: the owner removed it in D15.

**The change test.**

- **The compare is on bits.** `i32.reinterpret_f32` and `i32.load` give the same four bytes as
  the `f32`. So `+0` and `-0` differ, and two equal NaN bit patterns are equal. This is
  `Object.is` with one difference: two NaNs with different bits count as a change. That runs a
  leaf that could skip, and it is never stale.
- **The compare sees the value after rounding.** `$fill`'s parameters are `f32`, so a host value
  arrives rounded [JS-API]. `Instance.draw` compares the raw host value (`src/evaluate.ts:184`). A
  change below `f32` precision therefore runs a leaf in TypeScript and skips it here. Both give
  the same bits. Only a `skips` count of the debug build could differ.
- **Each value is kept once.** This is the `instance-memory` layout (its Architecture › The
  layout), with one change that OQ8 made: the state slots keep a private copy, `last[]`, because
  the memory is exported.

```
 in[] slot      what holds last frame's value        how its change bit is set
 ─────────      ─────────────────────────────        ─────────────────────────
 state  0..n    last[i]                              compare, then write in[i] and last[i]
 static n..n+k  in[i], written by $init only         no compare: $fresh
 snap   n+k..W  in[i] is delta's own store           the step sets it when it writes the slot
```

- **A snapshot slot needs no copy.** The step writes a slot only on a rising edge, and it sets the
  change bit at that moment. After `$reset`, the old value stays in the slot, and the next rising
  edge compares with it. This is the rule of `instance-memory` (its Architecture › Why each
  decision matches today's).
- **The oracle.** For a program with no `delta`, the tests compare with `evaluate`, which skips
  nothing. For a program with `delta`, they compare each frame with a fresh `init(…).draw` that
  gets the same state sequence. The skip rule then exists twice, in `draw` and in the module, and
  neither can drift without a red test.

### What `toWasm` refuses

`toWasm` throws on five shapes:

- a jump outside the `emitBranch` shape,
- a backward jump,
- a `Ret` before the last instruction of a function,
- a call cycle,
- a call path whose stack cost is over the bound (phase 4).

The first four never come from the compiler. A throw there means a compiler bug (§10, the
TypeScript craft rule), and the checks keep commitments 5 and 6 true for a `Bytecode` object
that was built by hand. The fifth comes from a legal program, so it is a diagnostic that names the
costliest path, not a throw. **Cost:** a legal program that `evaluate` draws can be refused on the
wasm path.

**The stack cost of a path, not its call count.** The stack one wasm frame uses depends on its
locals and on its operand height, so a short path of wide frames can use more stack than a long
path of narrow ones. Proof B bounds two things for the same reason: the depth and the frame slots
(`runtime/src/verify.rs:31`–`35`). `toWasm` gives each function a cost, its locals plus its largest
operand height, and sums the costs along each call path. The suite has wide frames: `@LIM-07`
nests 200 deep in one expression, and `@LIM-08` has 2,000 terms. Phase 4 measures Node's budget
with the widest frame that `toWasm` can emit (OQ17), so a narrow test frame cannot hide it.

### The loader

`loadWasm(bytes)` reads the host table and returns `{ init(statics) }`. `init` returns
`{ draw(state), reset(), snapshots() }`, and `stats()` too on a debug build.

1. `init` checks every declared static name as an own key, and throws `InitError` with code
   `static_input_missing` for a missing one, as `src/evaluate.ts:117` does. It instantiates the
   module with an empty import object, then calls `$init`. Each `init` makes its own instance, so
   two instances share no memory.
2. `draw` refuses a short state with the message that `evaluate` uses
   (`src/evaluate.ts:148`–`151`). It calls `$fill`, reads `out[]` through one `Float32Array` view,
   and builds a fresh record. The record rule (`$kind`, `$args`, the own-property write) comes
   from one helper that `src/evaluate.ts` exports, so the two paths cannot disagree on the
   record's shape.
3. `reset` calls `$reset`. `snapshots` reads `on[]` and the snapshot slots, and builds the report
   with the helper that `src/evaluate.ts` exports for its own `snapshots`. The helper reports
   each block by its file index `when`, on both paths (OQ18). An entry is `{ index, values }`
   (OQ19).

A raw call to `$fill` skips the length check. A missing field then arrives as NaN. Constraints
names this cost.

### What a host still needs

The module has no imports and carries its host table. A host that is not JavaScript still needs
three things from outside the code:

```
                ┌──────────── module.wasm ────────────┐
 host ──$init──►│ in[]  statics                        │
      ──$fill──►│ in[]  state ─► leaves ─► out[]       │──► host reads out[]
                │ custom section: the host table       │
                └──────────────────────────────────────┘
        ▲ needs, from outside the code:
        1  the wrapper rules: InitError, the short-state check, the record shape
        2  the contract: call order, read-only regions
        3  a stack large enough for the costliest call path that toWasm accepts
```

1. **The wrapper rules.** `InitError`, the short-state check and the record shape live in
   `loadWasm`. A host that is not JavaScript writes them again from the table. In another
   engine, a call with too few arguments can be a call error, not NaN.
2. **The contract.** These rules hold for every host, and the module cannot enforce them,
   because it may not trap:
   - Call `$init` once before the first `$fill`. If not, every static input reads as `0`.
   - Pass the state fields to `$fill` in the table's order, as `f32`.
   - Do not write into `out[]`, the memo or the math tables. Read `out[]` only.
   Phase 8 writes the contract into `README.md`.
3. **The stack.** `toWasm` refuses a call path whose stack cost is over the bound (OQ12). The
   bound is measured on Node only (OQ17). A browser engine with a smaller stack, often
   JavaScriptCore, can still trap during a frame. The contract names this risk.

### Why the tests may use exact equality

§10 forbids exact equality between `evaluate` and the Rust runtime for the transcendentals. That
rule does not apply to this comparison, for three reasons:

1. For `+ − × ÷ √` on `f32` inputs, one `f64` operation and one rounding give the correctly rounded
   `f32` result [Figueroa]. WebAssembly computes the same operations in `f32` directly [WASM-NUM].
2. For `sin`, `cos`, `exp` and `pow`, both sides run one list of steps from `src/math.ts`, with
   only exact operations. `f32.demote_f64` and `Math.fround` both round to nearest, ties to even
   [WASM-NUM] [ECMA-262]. So the same input bits give the same output bits, in any engine, if each
   operation of the list gives the same bits on both sides. The phase 7 tests pin each operation.
3. A NaN payload is not deterministic in WebAssembly [WASM-NUM]. The tests treat any NaN as equal
   to any NaN.

`Mod` needs no shared list: the truncated remainder of two floats is exact, so any correct
algorithm gives the bits of JavaScript `%`.

## Implementation Plan

Each phase is one end-to-end step: a program that failed before runs after it (memory:
`feedback-commit-by-feature`). Every wasm test goes into `test/wasm.test.ts`. Its helper
`agree(source, statics, states)` draws each state through `loadWasm` and compares the record: with
`evaluate(bytecode, [...state, ...statics])` for a program with no `delta`, and with a fresh
`init(bytecode, statics).draw` for a program with `delta`. The same keys, the same bits, or both
NaN. Every state in a test has exactly the declared width.

**A constant program tests only `f32.const`.** The fold computes it at compile time, so
`out field y = 2 + 3 * 4` compiles to `Push 14, Ret`. A test of an instruction compiles with
`compile(ast, { fold: false })` (`src/compile.ts:690`), or reads its operands from the state.

**Both gates apply to every phase.** The test gate is the named command **and** `npm run check`.
The comprehension gate names only a topic. The agent writes the exact question, three lines or
shorter, at the phase boundary, so the owner cannot predict it.

### Phase 1 — a field program draws through wasm

Build:

- the encoder and the module layout, with no imports, `$memory`, `$init` (no parameters yet) and
  `$fill` (no parameters yet);
- `toWasm` for `Push`, `Add`, `Sub`, `Mul`, `Div`, `Neg`, `Ret`; one `out[]` slot per field leaf;
- the host table in its custom section, in the binary form, for fields only, and its reader in
  `loadWasm`;
- `loadWasm(bytes)` with `init` and `draw`, for fields only;
- the record helper, moved out of `evaluate` into an export of `src/evaluate.ts`;
- the exports from `src/index.ts`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: fields and arithmetic"`

- `a constant field draws its record`. `out field y = 2 + 3 * 4` gives `{ y: 14 }`.
- `arithmetic agrees bit for bit with evaluate`. The cases include `1 / 3`, `0.1 + 0.2`, `1 / 0`,
  `0 / 0`, and implicit multiplication. They compile with the fold off, so each instruction runs.
- `a folded Push of -0, NaN and ±Infinity keeps its value`. The same cases with the fold on.
- `the module validates and has one memory that never grows`.
- `outputs named fill, init, reset and memory validate and draw`.
- `the module exports no output name`.
- `loadWasm refuses a module with no host table, or with an unknown version`.
- `the host table decodes to what was encoded`, for every example, byte for byte on a second
  encode.

Comprehension gate topic: the bytes of one `f32.const`, and how the host finds the value of one
field in `out[]`.

### Phase 2 — state, comparisons and branches

Build: the `$fill` parameters, `LoadState` as a memory load, the five comparisons, the
`emitBranch` rebuild as `if/else`, the refusal of every other jump shape, the state names in the
host table, and the short-state check in `draw`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: state and branches"`

- `$fill takes the state fields as parameters, in the table's order`. It asserts `$fill.length`.
- `a short state is refused with the evaluate message`.
- `comparisons yield one or zero`.
- `any non-zero condition takes the first arm, NaN included`.
- `a four-arm piecewise chain agrees with evaluate on every interval`.
- `a WHEN override agrees with evaluate on both sides of its condition`.
- `a right-nested if chain two hundred deep agrees with evaluate`, as `@LIM-07`.
- `a jump outside the if/else shape is refused`. The input is hand-built: a backward `Jump`, and a
  `Jump` with no `JumpIfFalse` before it.

Comprehension gate topic: how `toWasm` finds the two arms from the two jump targets.

### Phase 3 — static inputs and objects

Build: the `$init` parameters, the static slots, the `InitError` check in `init`, one `out[]` slot
per object property, the static names and each object's `$kind` and `$args` in the host table,
and the object record.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: static inputs and objects"`

- `$init takes the static inputs as parameters, in the table's order`.
- `a missing static value throws InitError with code static_input_missing`.
- `a field that reads a static input agrees with evaluate`.
- `a name kind gives the static value as $kind, every frame`.
- `a call kind gives its name and a fresh $args array every frame`.
- `two instances of one module share no memory`.
- `the host table has no file:line`.

Comprehension gate topic: where in memory a static input sits, and which call writes it.

### Phase 4 — functions, `let`, reads between outputs, the memo and the depth bound

Build: `LoadLocal`, `StoreLocal`, `Call`, the local declarations, the call-cycle refusal, the
per-frame memo of zero-argument calls (OQ7), and the depth bound (OQ12): `toWasm` finds the call
path with the largest stack cost and refuses a program above the bound. The bound is half the
largest stack cost a module runs on Node (OQ17). The measurement is part of this phase, and its
result goes into this plan's status section.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: functions and reads"`

- `a let is computed once and read from a local`.
- `a direct call passes arguments as parameters`.
- `a caller reads its own locals after a call returns`.
- `a property reads a sibling and another object's property`.
- `a diamond call graph agrees with evaluate`.
- `a read fan-out twenty levels deep runs each level once per frame`, as `@LIM-03`, over a state
  field so that the fold keeps the calls.
- `a call fan-out through a function with an argument agrees with evaluate`, as `@LIM-06`.
- `a call path one unit of cost above the bound is refused with a diagnostic that names it`, for a
  long path of narrow frames and for a short path of wide frames.
- `a call cycle in hand-built bytecode is refused`.

Comprehension gate topic: what `$fill` runs when `tree_1.z` reads `tree_1.y`, and how many times
`tree_1.y`'s code runs in one frame.

### Phase 5 — `delta` blocks in `$fill`, `reset` and `snapshots`

Build: `on[]`, the step in `$fill` (each condition with a cleared memo, the rising-edge write of the
snapshot slots), the reset of `on[]` in `$init`, the `$reset` export, the block names and fields in
the host table, `reset()` and `snapshots()` in `loadWasm`, and the report helper moved out of
`src/evaluate.ts` into an export that both paths use. `evaluate`'s `snapshots()` reports the
block's file index through the same helper (OQ18): `SnapshotEntry` becomes `{ index, values }`
(OQ19), and with it the two tests that read `at` (`test/compile.test.ts:2115`, `:2955`), rows
`DELTA-21` and `DELTA-24` in `e2e/CASES.md`, `docs/02-language.md:205`–`207` and the
`snapshots()` lines of `delta.md`. The manifest gains `blocks: { index, at }[]` in file order
(OQ20): the type at `src/compile.ts:199`–`203`, the builder at `:1191`–`1212`, a test, and the
manifest sentence of `docs/02-language.md:263`–`265`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: delta"`

- `every scenario program of e2e/features/delta.feature agrees with a fresh init().draw on its
  frames`.
- `examples/delta.moveby agrees with a fresh init().draw over 400 seeded frames`.
- `two blocks on one field keep separate snapshots`.
- `reset makes the next true frame a rising edge`.
- `snapshots reports each block that is on, in file order, with an own key per field`. Each entry
  is `{ index, values }`, and `index` is the block's file index.
- `a block's index is its file position on every frame`. In `examples/delta.moveby` the table
  runs the second file block first. The `walk` block reports `0` and the `clock` block reports
  `1`, on a frame where only the `clock` block is on and on a frame where both are on.
- `evaluate and wasm report the same entries`, over the 400 seeded frames of the example.
- `two blocks on one line give two entries with two indices`. `DELTA-24` expected one `at` for
  both; the file index tells the two blocks apart.
- `no report holds a file:line`. On both paths, an entry has `index` and `values`, nothing else.
- `the manifest maps each block's index to its file:line`. For `examples/delta.moveby`:
  `[{ index: 0, at: "delta.moveby:17" }, { index: 1, at: "delta.moveby:18" }]`, whatever the
  table order. A program with no `delta` block gives `[]`.

Comprehension gate topic: which snapshot slot a rising edge writes, and what `$reset` leaves in it.

### Phase 6 — the builtins that wasm can express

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
  phase 8's `Exp`, `Cos` and `Sin`. It is listed here and runs in phase 8.

Comprehension gate topic: the NaN path through the lowering of one builtin.

### Phase 7 — the language's `sin`, `cos`, `exp` and `pow`, in TypeScript

This phase changes no wasm code. It makes `evaluate` compute the four functions with musl's `f32`
algorithm, so that phase 8 has an oracle to match. It is a behaviour change of `evaluate`: the
last bits of a transcendental can move.

Build:

- the operation list in a new file, `src/math.ts`: `f64`, `f32`, `i32` and `i64` operations, table
  loads, and a select or a forward branch; its TypeScript interpreter, with `i64` as `BigInt` or as
  two 32-bit halves;
- `sinf`, `cosf`, `expf` and `powf` of musl written as lists, with musl's MIT notice;
- the worst case of `__rem_pio2_large`'s `goto recompute`, found by exhaustion. The operation list
  cannot hold the loop, so a separate reference port in TypeScript keeps it and counts the passes.
  That port exists only for this proof and lives with the tests. Every finite `f32` from about
  2^28·π/2 upward goes through it. The domain is finite, so the largest count is a proof. The list
  unrolls to that count, and the count goes into this plan's status section;
- the `Sin`, `Cos`, `Exp` and `Pow` arms of `src/evaluate.ts` call the interpreter, and the header
  comment of `src/evaluate.ts` says so;
- the `CLAUDE.md` §10 rule on numbers: the transcendentals are bit-identical between `evaluate`
  and wasm, and stay approximate against the Rust runtime; surface `F` gains `src/math.ts`;
- `docs/04-bytecode.md:164`, `docs/06-runtime.md:279` and `README.md:176` state the definition;
- any scenario whose pinned value moves, with its row in `e2e/CASES.md`, re-measured. On
  2026-11-30 a probe moved every inexact result by one `f32` step and the suite stayed at 1503 of
  1503, so few rows are expected to move;
- the differential test regenerated. Its tolerance against Rust stays.

Test gate: `npx vitest run test/compile.test.ts -t "math: the definition"`, then
`node scripts/differential.mjs && npm run test:runtime`, then `npm run check`.

- `sin, cos and exp give a NaN for a NaN and the IEEE value at ±0 and ±Infinity`.
- `pow of ±1 to NaN or ±Infinity is 1, and every other IEEE special case holds`.
- `each function stays under one unit in the last place, over seeded samples`, against `Math.*` in
  `f64`. The test states the measured largest error.
- `each operation of the list gives the bits that IEEE 754 defines`, over a grid per operation,
  `i64` included.
- `the algorithm calls no Math function but fround, floor, trunc and sqrt`. A source scan.
- `sin of a huge argument is reduced exactly`: `sin(1e30)`, and the input of the largest
  recompute count.

Comprehension gate topic: one step of the range reduction for a given input, and what a fused
multiply-add there would change.

### Phase 8 — the math in the module, `Mod`, the examples, and the binding text

Build:

- `$sin`, `$cos`, `$exp` and `$pow`, encoded from the lists of `src/math.ts`, with no `loop`;
- the math tables as a data segment;
- `$mod`, an exact remainder as an unrolled sequence with no `loop`, and the `r < 0 → r + abs(b)`
  fix around it;
- an amendment to `CLAUDE.md` §10, commitments 3, 5 and 6, that states what holds on the wasm path;
- one line for `src/wasm.ts` in the `README.md` layout, and a host section in `README.md` with
  the contract of Architecture › What a host still needs, point 2;
- the module size of each example, recorded in this plan's status section.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: transcendentals and examples"`

- `sin, cos, exp and pow agree with evaluate bit for bit`. Seeded samples over every binade, and
  the special values. A comment above the test states the three reasons from Architecture.
- `each operation of the list gives the same bits in wasm as in the interpreter`.
- `% agrees with evaluate bit for bit`, over the pair classes of `mod-pi-tau` and a zero divisor.
- `the module of every example has no import section`.
- `pow of ±1 to NaN or ±Infinity is 1`.
- `interpolate with every curve agrees with evaluate` (from phase 6).
- `every example agrees with its oracle on 400 samples`. It uses the ranges in
  `scripts/differential.mjs`.

Comprehension gate topic: why exact equality holds for the transcendentals on every host, and
what would break it.

One run outside the gate: every `f32` input of `sin`, `cos` and `exp` (2³² each) through the
interpreter and the module, 0 differences expected. Record the result in this plan's status
section.

### Phase 9 — `$fill` skips a leaf whose reads did not change, and the debug build

**Depends on `leaf-memo` phase 1**, which adds `reads` to the output table. That plan is
`implemented`, so the dependency is met.

Build: `last[]`, `$fresh`, the compare of each state slot with `last[]`, the change bit of each
snapshot slot in the step, the OR chain per leaf, the memo flag of each skipped leaf, and the reset
in `$init`. Also the debug build of `stats()`: the `{ stats: true }` option, `counts[]`, the three
increments, and `stats()` in `loadWasm`.

Test gate: `npx vitest run test/wasm.test.ts -t "wasm: skip unchanged leaves"`

- `over every example, 200 seeded frames agree with the oracle`. Each frame changes a random subset
  of slots, with values from `0`, `-0`, `NaN`, `±Infinity` and random finite numbers.
- `a leaf whose reads did not change is not run`. The test writes a sentinel into the leaf's
  `out[k]` through a view, draws the same state, and finds the sentinel in the record. A run
  would overwrite it. This is also the contract's warning, shown.
- `+0 to -0 runs the leaves that read the slot`.
- `the first $fill after $init runs every leaf`.
- `a host write into a state slot of in[] does not reach the next change test`.
- `a rising edge that stores the old snapshot value again runs no leaf that reads only that slot`.
- `the memory holds no copy of a static slot or a snapshot slot`. It asserts the memory size.
- `the debug build's stats equal Instance.stats over every example and 200 seeded frames`, and
  over every scenario program of `e2e/features/memo.feature`.
- `the release build has no counter, no counts region and no stats()`. It compares the two builds
  of each example: the release code section equals the debug one with the increments removed.

Comprehension gate topic: why a static slot needs no compare, and what a host write into `out[]`
does to the next frame.

## Requirements

Functional:

- [x] `toWasm` output passes `WebAssembly.validate` for every program in `test/wasm.test.ts` and
      in `examples/`.
- [x] For each of those programs and each state of the declared width, the `loadWasm` record
      equals the oracle's record: the same keys, the same bits, or both NaN.
- [x] `loadWasm(bytes)` draws every example with no `Bytecode`.
- [x] `draw` refuses a short state with the `evaluate` message. `init` throws `InitError` for a
      missing static value.
- [x] `toWasm` throws on a backward jump, on a jump outside the `emitBranch` shape, and on a call
      cycle. It refuses a call path whose stack cost is over the bound, with a diagnostic that names
      the path.
- [x] An output named `fill`, `init`, `reset` or `memory` compiles, validates and draws.
- [x] The module exports no output name. A host reads every value from `out[]`.
- [x] A program with `delta` draws the frames of a fresh `init(…).draw`. `reset()` behaves as
      before. `snapshots()` on both paths reports `{ index, values }` per block that is on, in
      file order, with the block's file index, the same on every frame. No report holds a
      `file:line`.
- [x] `manifest.blocks` lists each `delta` block as `{ index, at }` in file order. `index` is the
      key of a `snapshots()` entry, and `at` is its `file:line`. A program with no block gives
      `[]`.
- [x] `max(sqrt(-1), 1)` gives NaN in `evaluate` and in wasm.
- [x] A folded `Push` of `-0`, `NaN`, `Infinity` or `-Infinity` gives the same value in wasm.
- [x] `pow` of ±1 to a NaN or infinite power gives `1` in `evaluate` and in wasm.
- [x] `%` gives the bits of `evaluate` in wasm.
- [x] No module has an import section. Each instantiates with an empty import object.
- [x] `sin`, `cos`, `exp` and `pow` give the same bits in `evaluate` and in wasm, for every input
      the tests try, and for every `f32` input of `sin`, `cos` and `exp` in the one run outside
      the gate.
- [x] `src/math.ts` calls no `Math` function but `fround`, `floor`, `trunc` and `sqrt`.
- [x] `$fill` runs a leaf only after `$init`, or when a slot in its read-set changed bits.
- [x] A debug build (`{ stats: true }`) gives `stats()` equal to `Instance.stats()`. A release
      build has no counter instruction and no `stats()`.
- [x] `README.md` states the host contract.

Non-functional:

- [x] No new npm dependency. `dependencies` in `package.json` still lists only `langium`.
- [x] Each module has exactly one memory. No module contains `memory.grow` or `loop`.
- [x] Every memory address in a module is a compile-time constant below the memory size.
- [x] `npm run check` is green at every phase boundary.
- [x] The status section records the module size of each example, the depth bound, and the
      largest recompute count of `__rem_pio2_large`.

## Non-goals

- **Run an untrusted `.wasm` file safely.** The owner accepted this cost with option B.
  Untrusted bytecode now goes through `src/verify.ts`: `retire-runtime` retired `runtime/` on
  2026-12-01 and ported its verifier. A foreign `.wasm` file is still not checked.
- **Retire `runtime/`, or take `evaluate` out of the public API.** The owner kept both in this
  plan (Architecture › The forks the owner closed). `retire-runtime` retired `runtime/`, and
  `evaluate` stays public (its OQ2).
- **Give `runtime/` the language's transcendentals.** It kept `f32::sin` and the others, and the
  differential test kept its tolerance, until `retire-runtime` retired the crate.
- **Fold `sin`, `cos`, `exp` or `^`.** Commitment 7 keeps them out of the fold (owner,
  2026-11-30). `runtime/` is gone since `retire-runtime`. A later plan can revisit the rule, with
  its own bit-for-bit gate.
- **Fix D1 inside `runtime/`.** `retire-runtime` retired that crate, and D1 closed with it.
- **A CLI, multi-file `import`, or the bytecode wire format.** On the wasm path, the `.wasm` file
  with its host table replaces the wire format. A standalone module still needs a host that calls
  `$fill` and reads the memory. A module that runs as a program, with WASI and a start function,
  is that CLI.
- **Optimise the module.** Commitment 7 allows only a change that gives the same bits for every
  input, and a general wasm optimizer does not promise that.
- **Rename `npm run build:wasm`.** It built the Rust runtime, and `retire-runtime` deleted it.
  The new path needs no wasm toolchain.
- **Rewrite the handbook.** Parts 4 to 6 described the runtime path. `retire-runtime` rewrote
  them when it retired `runtime/`.
- **Remove `BlockEntry.at` from the `Bytecode`.** Only the report drops the `file:line` (OQ18).
  The manifest gains the index-to-line map (OQ20), and the `Bytecode` keeps its own copy. The
  `Bytecode` is the build's output, and fork I gives the line to the build. The differential and
  the Rust runtime read no `at`, so the field costs nothing to keep.

## Open Questions

None. The forks of the source-of-truth proposal are in discussion and are not questions yet
(Status).

## Constraints

Each §10 architectural commitment, and how this plan treats it:

1. **No dependencies, no allocator — kept.** `src/wasm.ts` and `src/math.ts` add no npm package.
   The math is a port of musl, and the port keeps its MIT notice. The memory has a fixed size and
   never grows. Every address is a compile-time constant below that size, so no load or store can
   trap. A table load uses an index that the algorithm bounds, and the phase 8 tests cover the
   bound.
2. **The runtime never parses — kept.** The module holds no parser. The engine decodes the binary,
   as it decodes any wasm module. `loadWasm` reads the host table, which is data, not code.
3. **Nothing is evaluated until both proofs pass — traded on the wasm path.** The owner accepted
   this with option B.
   - The engine's validator checks the operand stack at each block boundary before the module
     runs [WASM-VAL]. That is the rule Proof A copies.
   - The compiler checks Proof B's premise, an acyclic call graph. `toWasm` checks it again.
   - Proof B's bounds are not needed, because the engine owns the call stack and the locals. The
     limits `MAX_STACK`, `MAX_FRAME` and `MAX_CALLS` (`runtime/src/verify.rs:31`–`35`) do not
     apply. A program that the Rust verifier rejects for size can therefore run as wasm. The
     engine's call stack is the exception: `toWasm` keeps its own depth bound, measured on Node
     (OQ12, OQ17).
4. **First-order — kept.** Every call is a `call` with a constant index. The module has no table
   and no `call_indirect`.
5. **Recursion is checked twice — kept.** The compiler checks it, then `toWasm` checks it.
6. **Jumps are forward-only — kept.** `toWasm` accepts only the forward `emitBranch` shape. It
   emits no `loop` and no `br`. With an acyclic call graph, every call ends. The math functions
   and `$mod` follow the same rule: `__rem_pio2_large`'s `goto recompute` is unrolled to the count
   that phase 7 proves by exhaustion.
7. **Exact optimization only — kept.** Each bytecode instruction becomes a fixed wasm sequence,
   and the bytecode is the output of stage 5b (`src/fold.ts`), which gives the bits of the
   source. Wasm float results are deterministic except for NaN bits [WASM-NUM], so the engine
   cannot reassociate. A skip returns the bits that the same code gave for the same input bits.
   The memo returns the value that the same function gave in the same frame.
8. **Every error is a compile-time or verify-time error — kept for the module.** No `f32`
   instruction traps, and no address is out of range. The math functions use no instruction
   that can trap: a float-to-integer conversion is `i32.trunc_sat_f64_s`, never
   `i32.trunc_f64_s`, and there is no integer division [WASM-NUM]. The short-state error and
   `InitError` move into the wrapper. The depth bound refuses a too-deep program at compile time.
   **Cost:** a raw call to `$fill` or `$init` with too few arguments gets NaN, not an error. The
   host contract in `README.md` says so (phase 8). The bound is measured on Node only (OQ17), so a
   browser engine with a smaller stack, often JavaScriptCore, can still trap.

Other rules this plan must not break:

- **The open decision on `int` stays open** (§10). One number type stays. Option B makes the
  decision weigh more: `i32.div_s` would put a real trap into every module. The `i64` operations
  of `src/math.ts` are internal to the four functions, and no source program sees them.
- **`toWasm` never sees user input.** It reads compiler output, so a throw is a compiler bug
  (§10, TypeScript craft rule). The depth refusal is a diagnostic, not a throw.
- **The grammar and `src/generated/` stay unchanged.** No phase edits `src/moveby-lang.langium`.
- **The language stays a pure function.** The module keeps state between calls: the record,
  `out[]`, `last[]`, `on[]` and the snapshot slots. A frame's record depends only on that frame's
  input bits and, for a program with `delta`, on the snapshot history, as in `draw`.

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
  is any name. Memory instructions: `f32.load` and `i32.load` read the same bytes.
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
phase 3 (`src/compile.ts`, `src/fold.ts`). Stale since `fold` reached `implemented` (Status).**

- `src/compile.ts:82–107, 124, 199–203, 315–335, 690, 715, 1113–1123, 1151–1153, 1191–1227, 1309–1312, 1725, 1952` ·
  `src/evaluate.ts:77–97, 113, 117, 142, 148–151, 153–175, 156–162, 184–203, 210–231, 331–356,
  426–438, 439–446, 462–463, 481–487, 512–531` · `src/index.ts:22–32` ·
  `runtime/src/eval.rs:388–422` · `runtime/src/verify.rs:31–35` · `test/compile.test.ts:1067`.
- `.claude/tasks/fold.md`, Context (the values a `Push` can hold) and Architecture (rules 6–8).
- `e2e/features/memo.feature` (`@MEMO-11`, `@MEMO-23`), `e2e/features/limits.feature`
  (`@LIM-03`, `@LIM-06`, `@LIM-07`), `e2e/features/delta.feature`.
- The `emitBranch` shape after the fold, and what the fold does to each phase 1 program: measured
  2026-11-30 on Node 24.11 with two scripts that were not kept. Phases 1 and 8 reproduce both.
- The e2e probes of 2026-11-30 (one `f32` step on every inexact transcendental; state rounded to
  `f32` before the change test): 1503 of 1503 each, in a scratch copy. The scripts were not kept.
- Moveby decisions 42 and 57:
  `~/works/interactive-resume/docs/engine-library/10-decisions.md`, rows 42 and 57, read
  2026-12-01.
- Decision H, decision 42 and fork I: board (`.claude/tasks/_index.md`, `wasm-backend` note);
  `.claude/docs/moveby-lang-redesign-20261129.md` §5 (`W`), §7 (H, I);
  `.claude/docs/animation-language-gap-20261129.md` §2, §7.4.
- `leaf-memo` read-sets: `.claude/tasks/leaf-memo.md`, Decision and phase 1.
- The layout that keeps each value once: `.claude/tasks/instance-memory.md`, Decision,
  Architecture › The layout, and › Why each decision matches today's. That plan is `proposed`.
  This plan takes its layout, not its build, so it does not depend on it.
- Measurements on Node 22.18 and `rustc`, 2026-10-25: the D1, D2 and D3 effects; `f32.max` and
  `f32.min` on NaN and on signed zeros; an export's `length` and a missing argument. The scripts
  were not kept. The phase 1, 2, 6 and 8 tests reproduce each result.

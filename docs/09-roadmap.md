*moveby-lang Handbook · Part 9 of 9 — Roadmap*

# Done, missing, and next

**What exists today, what a full version needs, and the order to build it in.** This part is the
only one that describes work rather than code.

[Index](README.md) · [1 Overview](01-overview.md) · [2 Language](02-language.md) ·
[3 Compiler](03-compiler.md) · [4 Bytecode](04-bytecode.md) ·
[5 Verification](05-verification.md) · [6 Runtime](06-runtime.md) ·
[7 Testing](07-testing.md) · [8 Recipes](08-recipes.md) · **9 Roadmap**

---

## Contents

- [01 · Where the project stands](#01--where-the-project-stands)
- [02 · The seam, closed](#02--the-seam-closed)
- [03 · What a full version needs](#03--what-a-full-version-needs)
- [04 · Done](#04--done)
- [05 · To do, in order](#05--to-do-in-order)
- [06 · Known limits, with their causes](#06--known-limits-with-their-causes)
- [07 · The decision that blocks the value representation](#07--the-decision-that-blocks-the-value-representation)
- [08 · Deliberately not planned](#08--deliberately-not-planned)

---

## 01 · Where the project stands

```mermaid
flowchart LR
  subgraph built["BUILT and green"]
    direction TB
    G["grammar + compiler<br/>programs of many files"]
    V["verifier<br/>src/verify.ts"]
    E["interpreter<br/>src/evaluate.ts"]
    W["wasm module + loader<br/>src/wasm.ts"]
    X["editor extension"]
  end

  subgraph missing["NOT BUILT"]
    direction TB
    CLI["CLI"]
    FW["a check of a foreign .wasm file"]
  end

  built --> missing

  style built fill:#e0eadf,stroke:#3c6444
```

**Fig 1** A compiled program reaches a host as a `.wasm` module with its host table, or runs on
the interpreter. Both run only bytecode the verifier passed.

**Measured on 2026-12-01:** `npm run check` is green: 511 vitest tests, 1,734 scenarios on each
backend, 526 catalogue rows, 37 expected failures.

| Part | State | Evidence |
|------|-------|----------|
| Front end | Complete for the current language | `test/compile.test.ts`, `test/modules.test.ts`, exact bytecode assertions |
| Verifier | Complete: Proof A, Proof B, the tables, the fields | `test/verify.test.ts`, 27 codes |
| Delivery | A module with no imports and a fixed memory, and its loader | `test/wasm.test.ts`; the behaviour suite on both backends |

---

## 02 · The seam, closed

Until 2026-12-01 the compiler emitted a TypeScript object, and a second evaluator, a separate crate,
consumed a struct of its own. Nothing serialised between them. The `wasm-backend` plan closed the
seam with a different artifact: `toWasm` writes the program as a WebAssembly module, and the
module's custom section `moveby.host` carries what a host needs. `retire-runtime` then retired the
crate and moved its verifier to `src/verify.ts`.

So **no bytecode wire format is needed** for delivery. A host ships the `.wasm` file.

What stays open:

| Consequence | Evidence |
|-------------|----------|
| A `.wasm` file from another source is not checked | The verifier reads bytecode; `loadWasm` reads a module, and only the engine's validator checks it (Part 5 §07) |
| A host that runs bytecode from a file or a network needs a reader | `verify` takes a `Bytecode` object. No wire format defines one |

---

## 03 · What a full version needs

A full version is not a bigger language. It is the same language with the surrounding parts built.

| Part | Why it is needed | Size |
|------|------------------|------|
| A CLI | Compile a file to a `.wasm` module without writing a script | Small |
| A check of a module's provenance | A host that loads `.wasm` files from elsewhere has only the engine's validator | Medium: a signature, or a reader that verifies the bytecode a module was built from |
| A bytecode wire format | Only for a host that wants bytecode rather than a module | Medium. See §05 item 1 |

---

## 04 · Done

| Area | What works | Where |
|------|-----------|-------|
| Grammar | `dynamic`/`using`, `let f a =`, `let … in`, `if/then/else`, 5 comparisons, implicit multiplication, comments | `src/moveby-lang.langium` |
| Compiler stages | collect, check, acyclic, emit, link | `src/compile.ts:120` |
| Diagnostics | 14 distinct messages, 15 `errors.push` sites | `src/compile.ts` |
| First-order rule | Two messages: a function used as a value, and a number called | `src/compile.ts:271` and `:360` |
| No-recursion rule | Cycle found by name, reported as `a → b → a` | `src/compile.ts:417` |
| Instruction set | 32 instructions | `Op` in `src/compile.ts` |
| Proof A | Height table, checked at the target. Also the index and underflow checks. | `src/verify.ts` |
| Proof B | Cycle rejection, with no recursion in the walk | `src/verify.ts` |
| The fields | Each fact the bytecode states twice agrees | `src/verify.ts` |
| Error set | 27 verify codes, and `using_missing`, `dynamic_missing`, `input_too_short`, all distinct | `VERIFY_CODES` |
| Interpreter | `f32`-rounded, the oracle of the module | `src/evaluate.ts` |
| The module | No imports, a fixed memory, the module rules | `src/wasm.ts` |
| The gate | `npm run check`: `tsc`, vitest, the behaviour suite on both backends, the catalogue | `package.json` |

---

## 05 · To do, in order

### 1 · A bytecode wire format — for a host that wants bytecode

No longer blocking: a host ships the `.wasm` module (§02). A writer in `src/compile.ts` and a
reader beside `src/verify.ts`.

| Decision owed | Options | Recommendation |
|---------------|---------|----------------|
| The encoding | A fixed-width record per instruction, or a variable-length tag plus payload | **Fixed-width.** 8 bytes per instruction covers every immediate, and a fixed stride means the reader needs no length table. The cost is wasted bytes on nullary instructions. |
| Versioning | A magic number plus a version, or nothing | **Both a magic number and a version.** The instruction set will change, and a reader that misreads an old file silently is the worst failure here. |
| Where the verifier runs | In the reader, or after it | **After.** Keep the reader dumb: parse bytes into a `Bytecode`, then `toWasm`, `init` or `evaluate` run `verify`. Two jobs, two places. |

The reader takes untrusted input, so it owes its own error codes for a truncated or malformed
file. Those are decode errors and sit beside the 27 verify codes, not inside them.

### 2 · The host surface — done

`loadWasm(bytes).init(using)` and `instance.draw(dynamic)` (Part 6 §06). The input values cross by
path, once per frame.

### 3 · A CLI

`moveby-lang compile foo.moveby -o foo.rbc`. One command, reading `src/index.ts:71`.

### 4 · Multi-file programs — done

`import` and `move` follow the files a program names, through a resolver the host supplies, and a
cycle of files is an error. Part 2 §02.

### 5 · An exponent form for numbers

`src/moveby-lang.langium:112` accepts no exponent. `1e6` parses as `1 * e6` and produces a confusing
error. Part 2 §07 has the full behaviour.

This is a small grammar change with one risk: `1e6` currently has a meaning, so the change is not
purely additive. A program that multiplies by a variable called `e6` would break.

### 6 · A typed list of the lowered instructions — small

Part 8 §03 shows the one step of the recipe with no type help: `LOWERED` in `src/wasm.ts` is a set
of names. A `Record` over every `op`, as the verifier's `KNOWN` is, would close it.

### 7 · Property-based testing over generated programs

Part 7 §05 names this gap. The suite tests the malformed shapes somebody thought of.

Generate random instruction sequences, and assert one thing: **`verify` either refuses with a
code, or every path runs to the end with no throw and no trap.** That is the whole property. The
mutation sweep of `test/verify.test.ts` checks it for one-value changes of the examples.

### 8 · Frame-slot reuse

`src/compile.ts:311` never reuses a slot, so two `let` bindings in two different branch arms take
two slots. Part 3 §06 shows the layout.

**Do not build this yet.** The verifier has no frame limit, and a module's limit is 50,000 locals
per function. Build it when a real program hits that, and not before.

---

## 06 · Known limits, with their causes

| Limit | Cause | Workaround today |
|-------|-------|------------------|
| No exponent in a number | `src/moveby-lang.langium:112` | Write `1000000` in full |
| No comparison chaining | `src/moveby-lang.langium:81` uses `?`, deliberately | Write `a < b` and `b < c` with no joining operator — there is no `and`, so this needs `min`/`max` arithmetic |
| No boolean operators | Not in the grammar | A truth value is `1.0` or `0.0`, so `min(a, b)` is `and` and `max(a, b)` is `or` |
| No recursion | Proof B's premise. Part 5 §03. | Unroll by hand, or restructure as a closed form |
| One number type | Part 1 §07, undecided | `1/3` is `0.333…`, never `0` |
| A module of more than 1,000 parameters or 50,000 locals per function | the engine's limits (Part 6 §05) | `init` and `evaluate` run the program |
| A call path over the depth bound | half of Node's stack, for a module | the same |

> ### There is no `and`, and the language still has boolean logic
>
> The grammar has no `&&` and no `||`. That looks like a missing feature.
>
> A comparison returns `1.0` or `0.0` (Part 4 §06). So `min` and `max` already do the work:
>
> ```moveby-lang
> let both  a b = min(a, b)     // and
> let either a b = max(a, b)    // or
> let negate a = 1 - a          // not
> ```
>
> This is honest arithmetic, not a trick. `min(1.0, 0.0)` is `0.0`, which is false.
>
> **What it does not give is short-circuit evaluation.** Both arguments are always evaluated,
> because the language is strict. For a total language that is only a cost question, and §08
> explains why no short-circuit form is planned.

---

## 07 · The decision that blocks the value representation

**One number type, or `int` and `float`?** This is the owner's call, and it is the only item in
this part that another decision depends on.

| If | Then the value representation is | And |
|----|----------------------------------|-----|
| One number type | A bare `f32`, no tag | The module keeps no trap path. Today's state. |
| `int` and `float` | An `f32` plus a tag, or two instruction families | Integer division can trap, so the language must answer what `1/0` does |

The reason the second row is a one-way door: `f32` division by zero gives an infinity, and
**`i32.div_s` traps.** A trap is an error during a frame, which Part 6 §07 says no frame
raises.

Three answers exist. Each costs something different.

| Answer | Cost | What it keeps |
|--------|------|---------------|
| Forbid integer division | A language with `int` that cannot divide it | No trap, no analysis |
| Define `int` division to return a value | A rule nobody expects. What is `1/0`? | No trap, no analysis |
| Prove the divisor is non-zero at compile time | A dataflow analysis in `src/compile.ts` | No trap, and no surprising rule |

**Recommendation:** keep one number type until a real program needs integer semantics. The surface
leaves room for the ML answer — distinct operators per type, `+` against `+.` — so the upgrade
path stays open. `CLAUDE.md` §10 records the same decision under *The open decision*.

---

## 08 · Deliberately not planned

Each row is a thing a reader might expect, with the reason it is absent.

| Not planned | Why | What would change the answer |
|-------------|-----|------------------------------|
| Lambdas and higher-order functions | The first-order invariant buys direct calls, no closures, and unambiguous implicit multiplication. Part 1 §04. | A real program that needs to pass a function. Then read Part 1 §04 before building it, because the grammar change is the small half. |
| Recursion | Proof B's premise. Part 5 §03. | A program that needs it. The cost is the frame bound, and a depth limit would have to replace it. |
| Lazy evaluation | A thunk is a heap object, and a module's memory is fixed. | Nothing in sight. A strict language with no effects loses little. |
| Short-circuit `&&` and `||` | Every expression in the language is total, so skipping an arm saves time and changes no result. | Integer division. A trapping arm would make short-circuiting a correctness feature, not a cost feature. |
| Strings, arrays, records as values | The language computes one number. Part 1 §01. | A different project. |
| Reassociation, and the identities that are not exact | They change the last bit: `f32` addition is not associative, and `-0 + 0` is `+0`. Part 3 §01. | An owner ruling. The exact fold is built (Part 3 §07, 2026-11-30). Its gate is a bit-for-bit comparison of both paths over every example. |
| A garbage collector | Nothing allocates. | Any of the three rows above it. |

> ### The invariants are not preferences, and that is why this table is short
>
> Each "not planned" row above traces to one of the four invariants in Part 1 §04, and each
> invariant is the premise of a proof.
>
> So a feature request here is not a matter of taste. **Adding lambdas means answering what
> replaces the direct-call guarantee. Adding recursion means answering what replaces Proof B.**
>
> That is a higher bar than a normal backlog, and it is deliberate. The bar is what keeps a module
> free of imports, with a fixed memory and no trap path.
>
> It is not a veto. It is a price, and the owner sets it.

---

> Sources read for this part: `package.json`, `src/moveby-lang.langium`, `src/compile.ts`,
> `src/evaluate.ts`, `src/index.ts`, `src/verify.ts`, `src/wasm.ts`, `.claude/tasks/_index.md`,
> and `CLAUDE.md` §10.
>
> §01–§04 were rewritten on **2026-12-01**, when `retire-runtime` retired the crate; the test
> counts in §01 come from a full `npm run check` run on that date. The other line references
> point at the source as read on **2026-10-03**.
> **Names and rules are stable. Line numbers move.**

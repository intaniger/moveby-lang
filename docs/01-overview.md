*moveby-lang Handbook · Part 1 of 9 — Overview*

# The map

**Everything that `moveby-lang` is, and the one seam between its two halves.** This part gives the shape
of the system. It makes no claim that a later part does not prove.

[Index](README.md) · **1 Overview** · [2 Language](02-language.md) ·
[3 Compiler](03-compiler.md) · [4 Bytecode](04-bytecode.md) ·
[5 Verification](05-verification.md) · [6 Runtime](06-runtime.md) ·
[7 Testing](07-testing.md) · [8 Recipes](08-recipes.md) · [9 Roadmap](09-roadmap.md)

---

## Contents

- [01 · What the language computes](#01--what-the-language-computes)
- [02 · The two halves, and the one artifact between them](#02--the-two-halves-and-the-one-artifact-between-them)
- [03 · The three lifecycle bands](#03--the-three-lifecycle-bands)
- [04 · The four invariants](#04--the-four-invariants)
- [05 · Values that live in two places](#05--values-that-live-in-two-places)
- [06 · The file map](#06--the-file-map)
- [07 · The one open decision](#07--the-one-open-decision)

---

## 01 · What the language computes

A `moveby-lang` program is a mathematical function. It takes a record of numbers and returns one number.

```moveby-lang
dynamic { s }                              // the record the host supplies

let phase x = 0.6133x - 220.788          // a named function

let main =                               // the entry point, no parameters
    if s < 345 then 350.1
    else if s < 360 then 0.9267s + 30.3885
    else if s < 570 then s + 5 - cos(phase(s))
    else 1.2933s - 161.181
```

That is the whole language. There are no strings. There are no collections. There are no effects.
Nothing is carried between calls.

**This is not an animation system and not a renderer.** It computes numbers. A host that animates
something calls the program once per value and does the animation itself.

---

## 02 · The two halves, and the one artifact between them

The project has two halves, both in TypeScript. One artifact passes between them: **bytecode**.

```mermaid
flowchart LR
  SRC["source.moveby"]:::ts
  FE["front end<br/>Langium + compiler<br/>src/"]:::ts
  BC(["bytecode<br/>code · funcs · outputs · recordWidth"]):::seam
  VF["verifier<br/>src/verify.ts"]:::rs
  EV["interpreter<br/>src/evaluate.ts"]:::rs
  WM["module<br/>src/wasm.ts → .wasm"]:::rs
  OUT(["one frame<br/>a record of outputs"]):::seam

  SRC --> FE --> BC --> VF
  VF --> EV --> OUT
  VF --> WM --> OUT

  classDef ts fill:#e8eef7,stroke:#4a5a7a,color:#1b2330
  classDef rs fill:#f7ece4,stroke:#8a5a2a,color:#2a1a10
  classDef seam fill:#eef2e8,stroke:#3c6444,color:#17241a
```

**Fig 1** The module holds no parser. The front end is the only parser in the project, which is
why a module has no imports. `toWasm`, `init` and `evaluate` each run the verifier first.

The seam matters more than the halves. A reader who treats this as one program will not understand
why Part 5 exists.

> ### Why the verifier re-checks what the compiler just produced
>
> The compiler already rejects a recursive program by name. The verifier then rejects it again,
> by cycle detection on the call graph (`src/verify.ts`). That looks like duplicated work.
>
> It is not. **A `Bytecode` object can reach a path without passing through the compiler.** A
> host can build one, keep one from an older version of the front end, or change one. The paths
> trust what they run: a malformed program could trap the module, hang the interpreter, or give a
> wrong value with no error.
>
> So the two layers have two different jobs. The compiler's checks serve the author and give good
> messages. The verifier serves the machine and gives a stable code.

---

## 03 · The three lifecycle bands

Split the system by **when the code runs**, not by which folder holds it. Three bands.

```mermaid
flowchart TD
  subgraph C["COMPILE — once per source file"]
    direction LR
    C1["parse<br/>Langium"] --> C2["check<br/>names · arity · first-order"]
    C2 --> C3["acyclic<br/>reject recursion"]
    C3 --> C4["emit<br/>postfix + jump placeholders"]
    C4 --> C5["link<br/>lay out · patch targets"]
  end

  subgraph V["VERIFY — before anything translates or runs · THE TRUST BOUNDARY"]
    direction LR
    V1["Proof A<br/>operand stack, per function"] --> V2["Proof B<br/>acyclic call graph"]
    V2 --> V3["the tables and the fields"]
  end

  subgraph E["EVALUATE — once per frame"]
    direction LR
    E1["the interpreter<br/>evaluate · init().draw"]
    E2["the module<br/>$fill"]
  end

  C5 -->|bytecode| V1
  V3 -->|"passes: evaluate, init, toWasm"| E1
  V3 --> E2
```

**Fig 2** `toWasm`, `init` and `evaluate` each run the verifier first, and a refusal is one
stable code. `src/verify.ts` · `src/wasm.ts` · `src/evaluate.ts`

| Band | Runs | Allocates | Takes untrusted input | Part |
|------|------|-----------|-----------------------|------|
| Compile | Once per source file | Freely | No. The author wrote the source. | [3](03-compiler.md) |
| Verify | Before each `toWasm`, `init` and `evaluate` | One table per function, then drops it | **Yes. This is the trust boundary.** | [5](05-verification.md) |
| Evaluate | Once per frame | The module: nothing, its memory is fixed | No. The verifier already passed it. | [6](06-runtime.md) |

The middle band is the one a new reader will merge into the first. Keep it separate. It is the only
band that assumes its input is hostile.

---

## 04 · The four invariants

Four properties of the language are load-bearing. Each buys a guarantee that a later part depends
on. A change that breaks one invalidates a proof.

| Invariant | What it means | What it buys | What breaks without it |
|-----------|---------------|--------------|------------------------|
| **First-order** | A function is never a value. No lambda. A parameter is always a number. | Every call is direct and saturated. No closure to allocate. Implicit multiplication is unambiguous. | A closure representation, so a heap, so a collector. And `15exp(x)` becomes ambiguous. |
| **Strict** | Call by value. Operands run before the operation that consumes them. | The reading order is the evaluation order. | A thunk representation. Laziness needs a heap. |
| **No recursion** | The call graph is acyclic. | The frame array is sized at compile time. Proof B is possible. | Proof B has no bound. Frame use becomes unknown. |
| **Total branches** | Every `if` has an `else`. | Both arms leave the stack at the same height. Proof A can check the join. | An arm that produces no value. Proof A fails at the join. |

Part 2 §06 shows where each invariant appears in the grammar. Part 5 shows which proof each one
serves.

> ### Why implicit multiplication is legal here and not in most ML languages
>
> `moveby-lang` accepts `15exp(-x)` and `4.9(u^2)`. A number next to a term means multiplication.
>
> In a normal ML this is ambiguous, because `f x` applies `f` to `x`. So `15 exp(x)` would read as
> an application of `15`.
>
> **The first-order invariant removes the ambiguity.** A function is never a value, so application
> is always written with parentheses — `f(a, b)`. Juxtaposition can therefore have no other
> meaning, and the grammar reads it as multiplication.
>
> Curried application is the feature that would break this. Do not add it. The grammar header says
> so at `src/moveby-lang.langium:26`.

---

## 05 · Values that live in several places

Some facts are stated in more than one file. A silent second copy is the worst trap for a reader
who traces by hand, so every duplicate is listed here, with what catches a drift.

| Value | Homes | What catches a drift |
|-------|-------|----------------------|
| The instruction set | `Op` in `src/compile.ts`; its stack effect in `src/verify.ts`; its arm in `src/evaluate.ts`; its lowering in `src/wasm.ts` | `npx tsc --noEmit`, the first step of the gate: the verifier's table of names is a `Record` over every `op`, and each `switch` ends in a `never` arm |
| Evaluator semantics | `src/evaluate.ts` and the lowering in `src/wasm.ts` | the behaviour suite on both backends, and the sweeps of `test/wasm.test.ts`, bit for bit |
| `step` and `mix` definitions | the `Step` and `Mix` arms in `src/evaluate.ts` and in `src/wasm.ts` | BIF-01 and BIF-07 at their edges, on both backends |
| The `f32` width | `Math.fround` in `src/evaluate.ts`; `f32` in the module | the same: every comparison of the two paths is exact |
| A leaf's read-set | `reads` in the bytecode, from the compiler's walk; the verifier's own walk | `read_set_mismatch` |

> ### The duplicate a sweep over the examples does not catch
>
> A mutation test once changed the `step` boundary of the retired crate from `x < edge` to
> `x <= edge`. The sweep over the examples still passed, because no example used `step`. A unit
> test caught it.
>
> **The rule this gives:** a sweep covers only what the examples exercise. An instruction with no
> example needs a scenario that pins its published meaning. BIF-01 pins `step` on both sides of
> its edge, on both backends.

---

## 06 · The file map

```mermaid
flowchart TD
  subgraph TS["TypeScript — the front end"]
    G["src/moveby-lang.langium<br/>grammar + invariants"]
    GEN["src/generated/**<br/>parser + AST<br/><i>machine-written</i>"]
    CMP["src/compile.ts<br/>the five stages"]
    IDX["src/index.ts<br/>parse + compileSource"]
    EV["src/evaluate.ts<br/>reference evaluator"]
    G -->|langium generate| GEN
    GEN --> CMP
    CMP --> IDX
    CMP --> EV
  end

  subgraph RN["the paths"]
    VER["src/verify.ts<br/>the verifier"]
    WSM["src/wasm.ts<br/>toWasm + loadWasm"]
    MTH["src/math.ts<br/>sin · cos · exp · pow"]
    VER --> WSM
    MTH --> WSM
  end

  subgraph T["Tests"]
    FT["test/*.test.ts<br/>vitest"]
    E2E["e2e/<br/>the behaviour suite, on both backends"]
  end

  CMP --> VER
  VER --> EV
  IDX --> FT
  EV --> E2E
  WSM --> E2E
```

**Fig 3** `src/generated/**` is written by `npm run langium:generate` and is committed. An edit to
`src/moveby-lang.langium` without that command leaves the tests passing against a grammar that is no
longer the source of truth. `langium-config.json:8` · `package.json:18`

| File | Lines | Inputs | What it produces |
|------|-------|--------|------------------|
| `src/moveby-lang.langium` | 114 | — | The grammar. Its header states the four invariants. |
| `src/compile.ts` | 465 | AST | `Bytecode`, or a list of `Diagnostic` |
| `src/index.ts` | 75 | source text | `CompileResult`. The only call a host needs. |
| `src/evaluate.ts` | 173 | `Bytecode` + state | One number. A reference, not the shipped path. |
| `src/verify.ts` | 666 | `Bytecode` | success, or one stable code |
| `src/wasm.ts` | 2,584 | `Bytecode` | a `.wasm` module, or a diagnostic; and the loader |
| `src/math.ts` | 1,714 | — | the language's `sin`, `cos`, `exp` and `pow` |

---

## 07 · The one open decision

**The language has one number type.** The grammar declares one numeric terminal at
`src/moveby-lang.langium:112`. `evaluate` and the module use `f32` throughout.

A separate `int` type is **not** a small addition. It is a one-way door, and the owner decides it.

| Option | What it costs | What it gives |
|--------|---------------|---------------|
| Keep one number type | No integer semantics. `1/3` is `0.333…`, never `0`. | The module stays free of trap paths. |
| Add `int`, forbid integer division | Every arithmetic operation and literal changes. | No trap, and real integer semantics elsewhere. |
| Add `int`, define division to return a value | The same change, plus a rule nobody expects (`1/0 = ?`). | No trap. |
| Add `int`, prove the divisor is non-zero | The same change, plus a dataflow analysis in the compiler. | No trap, and no surprising rule. |

The reason this is a door and not a window: **`f32` division by zero gives an infinity, but
integer division traps.** In WebAssembly, `i32.div_s` traps on divide-by-zero and on
`MIN / -1`. A trap is an error during a frame, and `CLAUDE.md` §10 commitment 8 forbids one.

The decision also fixes the value representation. One number type needs no tag. Two number types
need a tag, or two separate instruction families.

**Recommendation:** keep one number type until a real program needs integer semantics. The surface
syntax leaves room for the ML answer — distinct operators per type, `+` against `+.` — so the
upgrade path stays open.

---

> Sources read for this part: `src/moveby-lang.langium`, `src/compile.ts`, `src/index.ts`,
> `src/evaluate.ts`, `src/verify.ts`, `src/wasm.ts`, `langium-config.json`, `package.json`, and
> `CLAUDE.md` §10. §02, §03, §05 and §06 were rewritten on **2026-12-01**, when `retire-runtime`
> retired the crate; the other line references point at the source as read on **2026-10-03**.
> **Names and rules are stable. Line numbers move.**

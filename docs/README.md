# moveby-lang — Handbook

**Start here.** This set of documents takes a reader with no prior context and ends with enough
detail to change the language safely.

Read the parts in order. Part 1 gives the map. Parts 2 to 6 follow one source file through the
system, in the order the code runs. Parts 7 to 9 are tools: the test harnesses, one end-to-end
recipe, and the roadmap.

---

## The parts

| Part | Document | Scope |
|------|----------|-------|
| 1 | [Overview](01-overview.md) | What `moveby-lang` is. The three lifecycle bands, and the one seam between the two halves. |
| 2 | [The language](02-language.md) | Grammar and surface syntax. Every form, and the four invariants that shape them. |
| 3 | [The compiler](03-compiler.md) | **Compile band** — everything that happens once per source file. Five stages. |
| 4 | [The bytecode](04-bytecode.md) | Reference. All 31 instructions, each with its stack effect and its two obligations. |
| 5 | [Verification](05-verification.md) | **Verify band** — the trust boundary. Proof A, Proof B, the tables and the fields, in full. |
| 6 | [The runtime](06-runtime.md) | **Evaluate band** — the module: `$init`, `$fill`, the memory, the host table, the module rules; and the interpreter. |
| 7 | [Testing](07-testing.md) | The gate, the hostile-program suite, and the comparison of the two paths. |
| 8 | [Recipes](08-recipes.md) | Add an instruction. The one change that touches every layer. |
| 9 | [Roadmap](09-roadmap.md) | What is done. What is missing. What a full version needs. |

---

## In one paragraph

`moveby-lang` is a small pure functional language over numbers. A program declares a STATE record and a
set of functions. Evaluation of the entry function against one STATE record gives **one number**.
The language has no strings, no collections, no effects, and no state between calls.

The project has two halves, both in TypeScript. A Langium front end compiles source to bytecode.
A verifier checks that bytecode, and then the interpreter runs it, or `toWasm` writes a
WebAssembly module that runs it. A module has no imports and a fixed memory.

---

## What to read for a given task

| Task | Read |
|------|------|
| Understand the project | Part 1, then Part 2 |
| Add a builtin function | Part 4, then Part 8 |
| Add an instruction | Part 8. It names every file in order. |
| Change the grammar | Part 2, then Part 3 §03 |
| Understand why a program was rejected | Part 5 §06 — the code table |
| Find out what is not built yet | Part 9 |
| Run the tests | Part 7 §01 |

---

## Three facts to carry into every part

1. **The module holds no parser.** The front end is the only parser. This is what keeps a module
   free of imports.

2. **Bytecode can arrive without passing through the compiler.** So the verifier re-checks every
   safety property itself, in Part 5, before `toWasm`, `init` or `evaluate` uses it. The
   compiler's checks are for the author. The verifier is for the machine. A `.wasm` file from
   another source is not checked.

3. **Some values live in several places.** Part 1 §05 lists every duplicate and what catches a
   drift. Read that table before any change.

---

> Sources read for this handbook: `src/moveby-lang.langium`, `src/compile.ts`, `src/evaluate.ts`,
> `src/index.ts`, `src/verify.ts`, `src/wasm.ts`, `test/compile.test.ts`, `test/verify.test.ts`,
> `package.json`, and `CLAUDE.md`. Line references point at the source as read on **2026-10-03**,
> and in Parts 1, 5 and 6 on **2026-12-01**. **Names and rules are stable. Line numbers move.**

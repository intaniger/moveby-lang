*moveby-lang Handbook · Part 7 of 9 — Testing*

# The gate

**How the project proves itself, and what each suite actually protects.** Run the gate before you
present any change.

[Index](README.md) · [1 Overview](01-overview.md) · [2 Language](02-language.md) ·
[3 Compiler](03-compiler.md) · [4 Bytecode](04-bytecode.md) ·
[5 Verification](05-verification.md) · [6 Runtime](06-runtime.md) ·
**7 Testing** · [8 Recipes](08-recipes.md) · [9 Roadmap](09-roadmap.md)

---

## Contents

- [01 · The commands](#01--the-commands)
- [02 · What each suite protects](#02--what-each-suite-protects)
- [03 · The two paths, compared](#03--the-two-paths-compared)
- [04 · The hostile-program suite](#04--the-hostile-program-suite)
- [05 · What a sweep does not catch](#05--what-a-sweep-does-not-catch)

---

## 01 · The commands

```bash
npm install
npm run langium:generate     # REQUIRED after any edit to src/moveby-lang.langium
npm run check                # the gate
```

| Command | Runs | Needs the network | Defined in |
|---------|------|-------------------|------------|
| `npm run check` | the gate: `tsc --noEmit`, vitest, the behaviour suite on `evaluate`, the same suite on the module, the vocabulary, the case catalogue, the expected failures | no, after install | `package.json` |
| `npm test` | vitest, `test/**` | no, after install | `package.json` |
| `npm run test:e2e` | the Cucumber suite on `evaluate` | no | `package.json` |
| `npm run test:e2e:wasm` | the same scenarios on the module that `toWasm` writes | no | `package.json` |
| `npm run test:expected-failures` | every `@bug` and `@must-fail` scenario fails as stated | no | `package.json` |
| `npx tsc --noEmit` | typecheck; also the first step of the gate | no | — |
| `npm run langium:generate` | regenerate the parser and AST | no | `package.json` |

**Measured on 2026-12-01:** 511 vitest tests, 1,734 scenarios on each backend, 526 catalogue rows
and 37 expected failures, all passing, in about 21 seconds.

> ### Regenerate after every grammar edit, or the tests lie
>
> `src/generated/**` holds the parser and the AST types. It is **committed**, and it is written by
> `npm run langium:generate`.
>
> Edit `src/moveby-lang.langium` without that command and every test still passes — against the **old**
> grammar. The grammar file is then no longer the source of truth, and the failure appears later,
> in a place that has nothing to do with the edit.
>
> `CLAUDE.md` §10 states the rule. `npm run build` runs the codegen first, so building is safe.
> Running `npm test` alone is not.

---

## 02 · What each suite protects

```mermaid
flowchart TD
  G["src/moveby-lang.langium"] --> FT
  C["src/compile.ts"] --> FT["<b>test/compile.test.ts</b><br/><i>surface → bytecode</i>"]
  VF["src/verify.ts"] --> VT["<b>test/verify.test.ts</b><br/><i>every rule, hand-built bytecode</i>"]
  EVT["src/evaluate.ts"] --> WT
  WS["src/wasm.ts"] --> WT["<b>test/wasm.test.ts</b><br/><i>the module against evaluate</i>"]
  EX["examples/*.moveby"] --> WT
  EVT --> E2E["<b>e2e/</b><br/><i>every scenario on both backends</i>"]
  WS --> E2E
```

**Fig 1** The behaviour suite and `test/wasm.test.ts` are the tests that read both paths. They
protect the drift risk of Part 1 §05.

| Suite | Protects |
|-------|----------|
| `test/compile.test.ts` | The surface language, the exact bytecode for small programs, every diagnostic message, the fold, and the first-order and no-recursion rules |
| `test/verify.test.ts` | Each rule of the verifier, with its exact code; that it accepts every program of the examples and the behaviour suite; the three entry points; a sweep of one-value mutants |
| `test/wasm.test.ts` | The module against `evaluate`, bit for bit; the host table; the module rules (`toWasm limits`) |
| `test/modules.test.ts` | Programs of many files |
| `e2e/` | The behaviour, through the public API, on `evaluate` and on the module (`e2e/CASES.md`) |

Several front-end tests assert the **exact instruction list**, not just the result. One is in
Part 3 §08. Those are the tests that catch an emitter change nobody intended.

---

## 03 · The two paths, compared

There are two implementations of one instruction set: the interpreter and the module. Two
implementations of anything drift.

```mermaid
flowchart LR
  EX["examples/*.moveby<br/>and the scenario programs"] --> CMP["compileSource"]
  CMP --> BC(["Bytecode"])
  BC --> TSE["evaluate / init().draw"]
  BC --> WM["toWasm → loadWasm"]
  TSE --> V{"the same bits?"}
  WM --> V
  V -->|no| F["FAIL, naming the input"]
  V -->|yes| P["pass"]
```

**Fig 2** Every comparison is exact: the arithmetic is IEEE in `f32` on both, and `sin`, `cos`,
`exp` and `pow` run one list of exact steps from `src/math.ts` on both. Any `NaN` equals any
`NaN`, because a `NaN` payload is not deterministic in WebAssembly.

Two places compare:

- **The behaviour suite runs twice.** `npm run test:e2e:wasm` runs each scenario on the module,
  and checks its own expected values. A green wasm run means every frame came from a module.
- **`test/wasm.test.ts` sweeps.** Every example over 400 samples that cross each breakpoint, and
  the scenario programs of `delta.feature` and `memo.feature` over their own frames, through the
  module, against `evaluate` or a fresh `init().draw`.

The read-sets are compared too, in a different way: the verifier walks the code of every leaf and
refuses a `reads` that differs (`read_set_mismatch`, Part 5 §05).

---

## 04 · The hostile-program suite

`test/verify.test.ts` feeds the verifier bytecode that no compiler would produce. This is the suite
that protects the paths' unchecked indexing.

| Test | Hand-built fault | Expected code |
|------|------------------|---------------|
| `a backward jump gives backward_jump` | `Jump(0)`; a jump to itself | `backward_jump` |
| `a jump out of its function gives bad_jump_target` | a jump into the next function's code | `bad_jump_target` |
| `two jumps that disagree at one target give height_mismatch` | arms that leave 2 and 1; two writes of 0 and 2 | `height_mismatch` |
| `unreachable code gives unreachable` | a `Jump` over a live instruction | `unreachable` |
| `a stack underflow gives stack_underflow` | `Add` on one value | `stack_underflow` |
| `each operation takes its operands, Mod among them; one fewer gives stack_underflow` | every operation, one operand short | `stack_underflow` |
| `a function that leaves two values gives not_one_result` | two pushes, then `Ret` | `not_one_result` |
| `a missing Ret gives missing_ret` | a function with no `Ret` | `missing_ret` |
| `a read past the record gives bad_state_index` | `LoadInput(2)` with `recordWidth` 2 | `bad_state_index` |
| `a read past the frame window gives bad_local_index` | `LoadLocal(2)` with `frame` 2 | `bad_local_index` |
| `a bad call gives bad_call_target, arity_mismatch or frame_delta_mismatch` | each of the three | each code |
| `an unknown instruction gives unknown_op` | `Floor`, `toString`, `null` | `unknown_op` |
| `an index that is not a non-negative integer gives bad_operand` | `-1`, `0.5`, `NaN`, `Infinity`, `'0'` | `bad_operand` |
| `a call cycle and a self call give call_graph_cycle` | `f` calls `g`, `g` calls `f`; `f` calls `f` | `call_graph_cycle` |
| `a chain of 100,000 functions does not overflow the stack` | a long chain, then the same chain closed | `call_graph_cycle` |
| `a program with no function gives no_functions` | no functions | `no_functions` |
| the tables and the fields | each rule of Part 5 §05 | each code |

Each test asserts the **exact** code, not merely that a refusal occurred, and starts from a
baseline that passes. A test that accepted any refusal would pass while the verifier refused for
the wrong reason.

`verify: guards` runs the same faults through `toWasm`, `init` and `evaluate`, and a sweep changes
one value of each example at a time: each mutant is refused with a stable code, or runs to the end
on all three, with no other throw and no trap.

> ### Write the hostile test by hand, not through the compiler
>
> Every test above builds a `Bytecode` literal. None of them compiles source.
>
> That is necessary, not lazy. `src/compile.ts` **cannot** emit a backward jump or a mismatched
> arm height — Part 5 §04 explains why. So a test that went through the compiler could not
> construct the fault at all.
>
> The verifier exists for bytecode that did not come from this compiler. The tests have to arrive
> the same way.

---

## 05 · What a sweep does not catch

A sweep over the examples covers only what the examples exercise. That limit was found by
mutation testing, not by reading: a change of the `step` boundary from `x < edge` to `x <= edge`,
in the crate that this project retired on 2026-12-01, passed the sweep, because no example called
`step`. A unit test that pinned the published meaning caught it.

**The rule this gives:** an instruction with no example needs a test that states what it means.
The behaviour suite does this for every builtin on both backends: BIF-01 pins `step` on both sides
of its edge, and BR-06 pins that a blend with `step` agrees with a branch. Part 8 step 7 puts it
in the recipe.

### Two gaps worth naming

| Gap | Consequence | Where it is tracked |
|-----|-------------|---------------------|
| No property-based testing over generated programs | A program shape nobody thought of is untested. The mutation sweep of `verify: guards` covers one-value changes of the examples only | Part 9, to-do |
| No check of a `.wasm` file from another source | The engine's validator is its only check | Part 5 §07 |

---

> Sources read for this part: `package.json`, `test/*.test.ts`, `e2e/CASES.md`, and `CLAUDE.md`
> §10. The test counts in §01 were taken from a full run of `npm run check` on **2026-12-01**.
> **Names and rules are stable. Line numbers move.**

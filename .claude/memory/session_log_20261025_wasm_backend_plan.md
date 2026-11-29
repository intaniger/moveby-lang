# Session log — 2026-10-25 — plan a WebAssembly backend (option B)

## 1. Initial Prompt

```
Can we compile this programming language to WASM?
```

Second prompt, after the agent's answer:

```
I want B, no interpreter.
```

## 2. What The Agent Understood

The question has two meanings. (A) Run the Rust runtime, the bytecode interpreter, as wasm. That
is the planned path, and it is blocked on a wire format and `#[wasm_bindgen]`. (B) Compile each
moveby-lang program to its own wasm module, with no interpreter. The owner picked B. B needs a plan before
any build (§3.1), so this session produced a plan, not code.

## 3. What The Agent Did

1. Answered the question with both meanings, a mapping table for B, and B's three costs: no wasm
   `sin/cos/exp/pow`, `verify.rs` bypassed, and a third evaluator.
2. Measured, in throwaway scripts on Node 22.18 and `rustc`:
   - wasm `f32.max` and `f32.min` propagate NaN, as JS `Math.max` does. Rust `f32::max` ignores
     the NaN.
   - Host-imported `Math.sin`, `Math.cos`, `Math.exp` and `Math.pow` matched
     `Math.fround(Math.x)` on 200,000 samples each, with 0 differences.
   - An exported function's `length` is its parameter count. A missing argument arrives as NaN.
3. Found three defects that exist today, and reported them without a fix:
   - D1: `max`, `min` and `clamp` on a NaN differ between `src/evaluate.ts` and `runtime/`.
   - D2: `evaluate` `mix` leaves `1 - t` unrounded, so 24,902 of 1,000,000 samples differ.
   - D3: a `let` binding leaks past its body (`src/compile.ts:315`).
4. Opened the WebAssembly 3.0 core spec and the JS API spec to cite fmin/fmax, the opcode list,
   and ToWebAssemblyValue.
5. Wrote `.claude/tasks/wasm-backend.md`. It translates the bytecode, not the AST, so one name
   resolver exists. It has five phases (a sixth under OQ3 b/c), and three Open Questions.
6. Added surface `W` (`src/wasm.ts`) to the `CLAUDE.md` §10 legend. Added the board row
   (`proposed`) and the D1 to D3 notes to `_index.md`.
7. Ran `npm run check`: 107 passed. No code changed. Nothing was committed.
8. Asked OQ1 to OQ3 with `AskUserQuestion`. The owner picked the recommended option each time:
   NaN in, NaN out; host `Math` imports; the delivery path only. Folded the answers into the
   plan's Decision and Architecture (T1, then T2). Removed Phase 6. Open Questions now reads
   *None*. The board row is `proposed` and waits for the owner's `approve` (T3).

## 4. What The Owner Changed Manually

Nothing.

## 5. The Correct Understanding

"Compile to WASM" in this project means option B: `toWasm(bytecode)` emits one module per program,
and `main(s, t, …)` returns an `f32`. The owner accepted that a module is safe only when our own
compiler produced it. "No interpreter" means the delivery path only. `evaluate` stays as the test
reference, and `runtime/` stays until a follow-up plan retires it. `max`, `min` and `clamp`
propagate NaN. `sin`, `cos`, `exp` and `pow` come from host `Math` imports.

## 6. Miscommunication

None. "No interpreter" had two readings. The plan asked it as OQ3, and the owner chose the
narrower one.

## 7. Next Steps

1. Get the owner's explicit `approve` (T3) for `.claude/tasks/wasm-backend.md`. Do not build first.
2. After T3 and `begin` (T4), build Phase 1 in `src/wasm.ts` and `test/wasm.test.ts`.
3. Write a separate plan for D3 (the `let` scope) in `.claude/tasks/`.
4. Write the follow-up plan that retires `runtime/`, after `wasm-backend` reaches `approved`.
5. Ask whether to bring `.claude/tasks/_template.md` in line with `CLAUDE.md` §3.2. It lacks
   Requirements, and its section order differs.

## 8. What Worked

- Measuring before claiming. The NaN, the import and the arity checks each took one small Node
  script. They turned three spec readings into facts, and they found D2.

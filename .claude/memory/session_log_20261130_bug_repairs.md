# Session log — 2026-11-30 — the nine `@bug` repairs

## 1. Initial Prompt

> There are several bugs detected as reported in @e2e/features tagged ` @bug `.
>
> Please fix it accordingly, no RFC.

## 2. What The Agent Understood

Nine scenarios carry `@bug` tags: D2 (mix `1 - t`), D3 ×2 (binding scope), D4 (builtin name),
D5 ×2 (`__proto__`), D6 (missing static input), D7 ×2 (built-in-named functions), D9 (deep
parens), D11 (read fan-out). Each scenario already states the required behaviour, so the fix is
to make the front end agree and remove tag + `Fails with:` line + CASES.md defect note. "No
RFC" is an owner order (R8 conditions: the fork is closed by the scenario; direct imperative).

## 3. What The Agent Did

- **D2** `src/evaluate.ts` `Mix`: round `1 - t` through `f32` before the product. Matches the
  Rust `Mix` exactly (`f32(f32(f32(1-t)*a) + f32(t*b))`); verified against the expected value
  `999.1032104492188` before editing.
- **D3** `src/compile.ts` resolve, `isLetIn`: a fresh slot per binding (reusing a shadowed
  name's slot overwrites the value the outer body still reads), and the name→slot entry
  restored (or deleted) after the body resolves.
- **D4** `src/compile.ts` collect: a `FunDecl` whose name is a builtin is a compile error
  (owner ruling 2026-10-04). Message: "`sin` is a builtin, so it cannot name a function…"
- **D5** `src/evaluate.ts`: frame and record writes go through a `setKey` helper that uses
  `Object.defineProperty`, so `__proto__` becomes an own data property instead of hitting the
  inherited setter.
- **D6** `src/evaluate.ts` `init`: `Object.hasOwn(statics, name)` instead of `=== undefined`,
  so `constructor`/`toString` inherited from `Object.prototype` no longer mask a missing value.
  The harness already builds statics with `Object.fromEntries`, so IN-11 keeps passing.
- **D7** `src/compile.ts`: `builtinOf(name)` guards the builtin lookup with `Object.hasOwn` in
  both resolve and emit; `constructor()` and `toString(…)` now reach the user function, and an
  undeclared built-in-named call reports `unknown function`.
- **D9** measured first: parens throw `RangeError` inside Chevrotain at ~50 deep; nested calls
  explode memory (D12, untagged — left alone). Fix: `compileSource` catches the `RangeError`,
  resets the shared services (a dead unwind leaves the parser corrupted — the D10 mechanism),
  and re-runs parse+compile on a worker thread with `stackSizeMb: 128`
  (`src/parse-worker.mjs`, plain JS on purpose; it registers `tsx` hooks itself when the entry
  point is TypeScript, and imports the built `./index.js` when it is not). Worker failure
  degrades to a diagnostic, never a throw. `npm run build` copies the worker to `out/`.
- **D11** `src/evaluate.ts`: one memo per frame (`evaluate` → `runLeaf`). A zero-argument call
  (a leaf, or a zero-parameter `let`) is remembered at `Ret` and re-read on a later `Call` hit.
  Frame purity (`e2e/features/purity.feature`) makes this semantics-preserving; a call with
  arguments never memoizes. The step ceiling stays as the guard for bytecode that did not come
  from the compiler.
- Features: removed `@bug @Dx` tags, `Fails with:` lines, and three stale comments (BIF-09,
  LIM-03, LIM-05). `e2e/CASES.md`: dropped the `**Defect Dx**` notes, rewrote the stale
  "LIM-03 shows it" sentence. Board: defects section rewritten (fixed vs open); the
  `wasm-backend` ph4 note and T9 note updated. `wasm-backend.md`: D2/D3 folded out of the
  plan (it owed the D2 fix in ph4).

## 4. What The Owner Changed Manually

Nothing. No manual edits this session.

## 5. The Correct Understanding

The scenarios were already the specification; the defects were implementation drift from them.
Two repair shapes are new knowledge. (a) The `__proto__`/`constructor` family is one defect
class: JavaScript object semantics leaking through lookups and writes that must be own-key
only — `Object.hasOwn` for reads, `Object.defineProperty` for writes. (b) A legal program can
need more parser stack than a thread has; the front end's answer is catch → reset services →
deep-stack worker, with a diagnostic ceiling, because a recursive-descent parser cannot be
made iterative inside Langium.

## 6. Miscommunication

None. The tags, the board's defect list, and the scenarios agreed; no question was needed.

## 7. Next Steps

- Answer the still-booked comprehension debts (`state-to-outputs` 8, `cucumber-e2e` 4) — the
  owner's; T9 waits on them.
- Write tests for D8 (state shifting statics) and D10 (parser state after a throw) — no test
  covers either.
- D12 (exponential parse time of nested calls) is unfixed and now the deepest front-end fault.
- `interpolate` and the revised `wasm-backend` await T3.

## 8. What Worked

Measuring before designing: the D2 expected value was computed from the Rust source's exact
expression before any edit, and D9's throw was caught red-handed in Chevrotain with a depth
sweep (40 ok, 60 throw) — so the fix targeted the real fault, not the guessed one.

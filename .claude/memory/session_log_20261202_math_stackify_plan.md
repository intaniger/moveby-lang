# Session log — 2026-12-02 — module size, wasm-opt, and the math-stackify plan

## 1. Initial Prompt

> I found that wasm output from compiled moveby program often resulted in large size. Can LLVM help ease this issue?

Then:

> Can we integrates `wasm-opt` to compile pipeline?

Then, after the agent offered three options (a) re-check the bound on the optimized module,
(b) accept the argument without a proof, (c) stackify locals inside `encodeMath`:

> (c) sounds good. Let's write an RFC

## 2. What The Agent Understood

"Large" was not defined. The agent measured before answering: where the bytes of a module go,
and what an off-the-shelf optimizer buys. LLVM is the wrong layer: `toWasm` writes wasm
directly, and the size optimizer of LLVM toolchains is Binaryen's `wasm-opt`. So the agent
measured `wasm-opt`, and then asked whether the saving could come from the encoder itself.

## 3. What The Agent Did

1. Compiled every example and every corpus scene that compiles without `resolve` (Node 22.23,
   `toWasm` at `d694e20`), and split each module by section and function.
2. Found two causes. **Small programs:** each transcendental is a fixed cost — `sinf` and
   `cosf` 11,359 bytes each (11,366 in the corpus: other table addresses), `powf` 4,282,
   `expf` 641, `%` 680. The lists are SSA: in `cosf`, 1,002 of 1,205 `local.set` are read
   once, 412 by the very next op. **Large programs:** `$fill` per leaf (full.beat4: 56 KB, 786
   memo-reset stores, 786 guarded call/store pairs) and the host table (23 KB, 16%).
3. Ran `binaryen@123.0.0` `wasm-opt` from a scratchpad install (no repo change):

   | module | raw | `-Oz` | `-Oz`, no inlining | brotli raw |
   |---|---:|---:|---:|---:|
   | ramp | 12,521 | 4,616 | 4,751 | 5,943 |
   | interpolate | 29,220 | 9,860 | 10,169 | 8,858 |
   | 12.chaos | 45,014 | 26,906 | 28,108 | 9,719 |
   | algorithm | 53,438 | 31,335 | 33,099 | 12,656 |
   | full.beat4 | 148,578 | 117,629 | 124,177 | 19,550 |

   No inlining = `--skip-pass=inlining --skip-pass=inlining-optimizing --skip-pass=inline-main
   --skip-pass=duplicate-function-elimination --skip-pass=merge-similar-functions`
   (`--no-inline='*'` had no effect). Plain `-Oz` merged full.beat4's 805 functions into 26, so
   `toWasm`'s depth bound no longer describes the shipped module. Bits: ramp, interpolate and
   12.chaos, about 20,000 sampled inputs each, 0 differences, for both variants. No `loop`, no
   import, `moveby.host` kept.
4. Found where `toWasm` runs in the host: `moveby/packages/moveby-build/src/scene.ts:126`,
   at build time. A `wasm-opt` step would go there, not in `src/wasm.ts` (commitment 1).
5. The owner picked (c). Prototyped the pass in the scratchpad, on the lists, then encoded with
   `mathModule`. Results, per function:

   | function | body bytes | locals (4-byte units) | operand height | frame cost (`20 + 4·(units + 2·height)`) | bits, 200,000 random 32-bit inputs |
   |---|---|---|---|---|---|
   | `sinf`, `cosf` | 11,359 → 5,304 | 1,801 → 308 | 3 → 5 | 7,248 → 1,292 | 0 differences |
   | `powf` | 4,282 → 1,836 | 665 → 92 | 3 → 7 | 2,704 → 444 | 0 differences |
   | `expf` | 641 → 373 | 138 → 25 | 2 → 4 | 588 → 152 | 0 differences |
   | `%` (`MODF`) | 680 → 680 | 11 → 11 | 5 → 5 | 104 → 104 | 0 differences |

   Estimated module sizes (original minus the body savings of the math functions found in it):
   delta 704 → 704 · interpolate 29,220 → ~14,396 · oscillate 13,318 → ~7,263 · projectile
   5,426 → ~2,980 · ramp 12,521 → ~6,466 · scene 12,691 → ~6,636 · 1.beat-i 27,647 → ~15,269 ·
   12.chaos 45,014 → ~32,636 · algorithm 53,438 → ~38,614 · full.beat4 148,578 → ~133,754.
6. Wrote the RFC `.claude/tasks/math-stackify.md` (`proposed`, one Open Question), its board
   row and note, and the decision page.

The first prototype pass is below (the measurement script around it is omitted). It had two
holes that the RFC's rule closes: it treated a parameter as safe even when the list writes it,
and a local written once as safe even when that write comes after the expression. It also
restored a value at the end of an arm, where the RFC checks condition 4 before the walk.

A second prototype applied the RFC's rule exactly. It decides conditions 1 to 4 on the original
list: one write, by `local.set`; one read; the read later in the write's list, or inside a
later arm of it. Its walk carries a scope set of locals written so far, copied into each arm,
and an arm's writes do not reach the enclosing list. Condition 6 then reads
`(v < p && !writes.has(v)) || (writes.get(v) === 1 && written.has(v))`. The numbers did not
change, to the byte: 0 differences on 200,000 inputs per function. Values kept by condition
4/5/6: `sinf` and `cosf` 0/12/5, `expf` 0/5/0, `powf` 0/20/0, `%` 0/0/0. A grep of `test/`
and `e2e/` found no test that pins a math frame cost, a `mathModule` length or a local count.
The one depth test (`test/wasm.test.ts:665`) builds program frames only.

```ts
const UNARY = /^(i32\.eqz|i64\.eqz|f32\.neg|f64\.neg|f64\.floor|f64\.trunc|f64\.promote_f32|f32\.demote_f64|i32\.trunc_sat_f64_s|i64\.trunc_sat_f64_u|f64\.convert_i32_s|f64\.convert_i32_u|f64\.convert_i64_u|i64\.extend_i32_u|i64\.extend_i32_s|i32\.wrap_i64|i32\.reinterpret_f32|f32\.reinterpret_i32|i64\.reinterpret_f64|f64\.reinterpret_i64)$/;
function eff(op: MathOp): [number, number] {
  switch (op.op) {
    case 'const': case 'local.get': return [0, 1];
    case 'local.set': return [1, 0];
    case 'local.tee': return [1, 1];
    case 'select': return [3, 1];
    case 'load': return [1, 1];
    case 'if': return [1, op.type === 'void' ? 0 : 1];
    case 'pure': return [UNARY.test(op.name) ? 1 : 2, 1];
  }
}
function walk(ops: MathOp[], f: (op: MathOp) => void) { for (const op of ops) { f(op); if (op.op === 'if') { walk(op.then, f); walk(op.else, f); } } }
const writesIn = (ops: MathOp[]) => { let w = false; walk(ops, (o) => { if (o.op === 'local.set' || o.op === 'local.tee') w = true; }); return w; };
const readsIn = (ops: MathOp[]) => { const r = new Set<number>(); walk(ops, (o) => { if (o.op === 'local.get') r.add(o.index); }); return r; };

export function stackify(fn: MathFunction): MathFunction {
  const reads = new Map<number, number>(), writes = new Map<number, number>();
  walk(fn.ops, (o) => {
    if (o.op === 'local.get') reads.set(o.index, (reads.get(o.index) ?? 0) + 1);
    if (o.op === 'local.set' || o.op === 'local.tee') writes.set(o.index, (writes.get(o.index) ?? 0) + (o.op === 'local.tee' ? 99 : 1));
  });
  const p = fn.params.length;
  const candidate = (t: number) => t >= p && writes.get(t) === 1 && reads.get(t) === 1;
  const stable = (v: number) => v < p || writes.get(v) === 1; // HOLE: see above
  const pending = new Map<number, MathOp[]>();
  const run = (ops: MathOp[]): MathOp[] => {
    const out: MathOp[] = []; const mine: number[] = [];
    for (const op of ops) {
      if (op.op === 'local.get' && pending.has(op.index)) { out.push(...pending.get(op.index)!); pending.delete(op.index); continue; }
      if (op.op === 'if') { out.push({ ...op, then: run(op.then), else: run(op.else) }); continue; }
      if (op.op === 'local.set' && candidate(op.index)) {
        let need = 1, i = out.length;           // the suffix of `out` that leaves one value
        while (need > 0 && i > 0) { i--; const [pop, push] = eff(out[i]); need = need - push + pop; }
        const expr = out.slice(i);
        if (need === 0 && !writesIn(expr) && [...readsIn(expr)].every(stable)) {
          out.length = i; pending.set(op.index, expr); mine.push(op.index); continue;
        }
      }
      out.push(op);
    }
    // a value defined here and read outside this list goes back, at the end of this list
    for (const t of mine) if (pending.has(t)) { out.push(...pending.get(t)!, { op: 'local.set', index: t }); pending.delete(t); }
    return out;
  };
  const ops = run(fn.ops);
  const used = new Set<number>(); walk(ops, (o) => { if ('index' in o) used.add(o.index); });
  const map = new Map<number, number>(); const locals = fn.locals.slice(0, p); for (let i = 0; i < p; i++) map.set(i, i);
  fn.locals.forEach((t, i) => { if (i >= p && used.has(i)) { map.set(i, locals.length); locals.push(t); } });
  const re = (l: MathOp[]): MathOp[] => l.map((o) => 'index' in o ? { ...o, index: map.get(o.index)! } as MathOp : o.op === 'if' ? { ...o, then: re(o.then), else: re(o.else) } : o);
  return { ...fn, locals, ops: re(ops) };
}
```

## 4. What The Owner Changed Manually

Nothing in the repository. The owner picked option (c) from the menu.

## 5. The Correct Understanding

The size of a small module is the math library, and its cost is SSA local traffic, not
missing optimization in general. A rewrite inside `encodeMath` gets most of the gain with no
dependency, and the depth bound stays honest because `encodeMath` measures the code it emits.
The rewrite belongs in the encoder, not in `src/math.ts`: then `evaluate` still runs the
proven list, and a fault in the rewrite shows as a difference between `evaluate` and the module.

## 6. Miscommunication

None on the request. One agent error, reported to the owner: the first answer said "`%` is 641
bytes". The 641-byte body is `expf`. `%` is 680.

## 7. Next Steps

- Wait for the owner's answer to OQ1 on the decision page, then fold it into
  `.claude/tasks/math-stackify.md` (T1, T2).
- Wait for T3. Then phase 1: `stackify` in `src/wasm.ts`, its tests in `test/wasm.test.ts`,
  the digests in `test/fixtures/example-module-digests.json`, the rows in `e2e/CASES.md`.
- Not planned: the per-leaf `$fill` code and the host table, the large-program levers.

## 8. What Worked

Measuring before answering: a section and function breakdown, then the optimizer's ceiling,
then the optimizer with inlining off. The third number separated "what an optimizer buys"
from "what breaks the depth bound", and it made option (c) easy to see.

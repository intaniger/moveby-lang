---
name: project-standalone-wasm-math
description: The owner wants the wasm module standalone (no imports); its sin/cos/exp/pow algorithm is the language's definition and evaluate runs the same algorithm. Decided 2026-11-30.
metadata:
  type: project
---

On 2026-11-30 the owner chose that a `wasm-backend` module has **no imports**. The module carries
its own `sin`, `cos`, `exp` and `pow`, and that algorithm **is the language's definition** of the
four functions. `evaluate` (`src/evaluate.ts`) runs the same algorithm in TypeScript, so the two
give the same bits on every host. This replaced the 2026-10-25 pick of host `Math` imports.

**Why:** the owner asked "I want wasm to be standalone executable", was shown four options
(imports / own math with tolerance / own math as the definition / both), and picked "The module
has its own math, and it becomes the language's definition. `evaluate` runs the same algorithm in
TS."

**How to apply:** never reintroduce a host import into the module (that also closed the `Mod`
import option). The TypeScript copy may call only exactly-defined operations (`+ − × ÷`,
`Math.fround`/`floor`/`trunc`/`sqrt`, bit operations) — no `Math.sin`. The Rust crate, which kept
`f32::sin` and a tolerance, was retired on 2026-12-01 (`retire-runtime`); every remaining
comparison of the four is exact. Owner
answered 2026-12-01: musl's `f32` functions define the four (OQ9), written once as an operation
list that `evaluate` interprets and `toWasm` encodes (OQ10); the math stays phase 7 of
`wasm-backend` (OQ15).

Related: [[session-log-20261130-wasm-backend-review]]

---
name: feedback-absolute-indices-for-hosts
description: An index a host reads (snapshot entries, block or leaf ids) is an absolute, compile-time position that never changes during a frame run — never a step order, never a rank among what is on.
metadata:
  type: feedback
---

An index that moveby-lang hands to a host is **absolute** and **unchanged during a frame run**. The
compiler fixes it from the source (a `delta` block's file index `when`, a leaf's slot). It is never
the order the runtime steps things in, and never a rank among the entries active this frame.

**Why:** the owner, 2026-12-01, picking OQ18 for `wasm-backend`: "an index must be absolute
unchanged index during frame run," then widening it the same day: "`snapshots()` can be changed
to ordinal index for both `wasm` and `evaluate`. Without `file:line`." Both paths report each
`delta` block by `when`, not by the table order `$fill` steps (dependency order,
`src/compile.ts:1113`–`1123`) and not by `i` in `on[]`. The recommendation had been (a), a
`file:line` in the module; the owner kept fork I whole and made `evaluate` match.

**How to apply:** when a plan exposes an index to a host, name the compile site that fixes it, say
which order it is *not*, and pin it with a test that reads the same index on two frames with
different activity (`examples/delta.moveby`: the table runs the second file block first; `walk` →
`0`, `clock` → `1`, alone and together). Never propose a per-frame or sorted position as a
host-facing id. Related: [[feedback-open-questions-on-a-decision-page]] (the owner answers with a
pick and a one-line rule; fold the rule in as a Requirement and a test, not as prose alone).

Related: [[session-log-20261130-wasm-backend-review]] [[project-standalone-wasm-math]]

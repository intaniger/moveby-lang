---
name: session-log-20261201-retire-runtime-plan
description: Plan to delete the Rust crate runtime/ — round 1 picks folded (port the verifier to TypeScript first), OQ6–8 open; probes show the engine validator does not replace the Rust verifier
metadata:
  type: project
---

## 1. Initial Prompt

"Since [wasm-backend.md](.claude/tasks/wasm-backend.md) is implemented, I want rust runtime
removed. Is it possible?" Then: "Yes. Also generates an artifacts follow [Moveby Decision Queue
(1).md] . ASD-STE100, with enough context, example, illustration, to human-reading." Then the
round-1 picks: OQ1 (b), OQ2 (a), OQ4 (a), OQ5 (c), OQ3 (a).

## 2. What The Agent Understood

A deletion refactor. The agent expected the owner to accept the loss of the guard for foreign
bytecode, and recommended that (OQ1 (a)).

## 3. What The Agent Did

Wrote `.claude/tasks/retire-runtime.md`, its board row and the decision page
(https://claude.ai/artifact/VQqEjLXvrnE2vxmrGG3mSE). Folded round 1, probed hand-built bytecode,
published round 2, explained OQ7 on request. Folded round 2: OQ6 (a), OQ7 (a), OQ8 (a), OQ5 still
void. Now 10 phases, OQ = none, `proposed`, T3 owed. Added under OQ7 (a): input paths unique and
prefix-free. Found D19 (a `wasm-backend` fault) and put it on the board. No code changed.
Nothing committed.

## 4. What The Owner Changed Manually

None. Another session built and committed `nested-inputs` (`7ae59ae`) in the same tree.

## 5. The Correct Understanding

The owner wants the Rust crate gone and wants the guard for foreign bytecode kept, at full
strength: all three entry points, and the fields Rust never checked. The owner does not want Rust's
size limits, which would refuse programs that run today. A plain port is not enough: `toWasm` and
`evaluate` trust `outputs[].reads`, and a false set gives a stale value with no error. `init` runs
a backward jump with no end.

## 6. Miscommunication

The agent's first page said the port "repeats much of what the engine's validator checks". It had
not tested that. The probes showed it is false.
A round-2 draft also said the gate might not show a refusal if the Rust limits came across. Its
measurement had skipped the outline scenarios. A full measurement showed `INT-37` and `LIM-07`
past the limits, and the plan and the page now say so.
The first OQ7 card also said option (a) leaves no stale value from a false field. Its range
check would have passed a wrong `delta` slot inside the right part of the record. The plan also
missed that `scripts/differential.mjs` (`readsTest`) checks the compiler's read-sets against
Rust's. The owner asked to have OQ7 explained, and the probes for that answer found both.

## 7. Next Steps

1. Wait for T3 on `.claude/tasks/retire-runtime.md`, then for "begin".
2. Check each `file:line` of the plan against the commit that phase 1 starts from.
3. In phase 1, turn the probe cases into tests of `test/verify.test.ts`.

## 8. What Worked

Probing hand-built `Bytecode` objects before writing a safety claim.
A comparison script before deleting a crate: ask what each of its tests compares, not only what it runs.
Dry-running a phase's gate command while writing it: the test-map counter matched four rows of an
unrelated table.
Measuring against `git archive` of a commit while another session edits the tree.

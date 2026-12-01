---
name: session-log-20261201-modules-plan
description: 2026-12-01 design thread for multi-file moveby-lang, ending in the RFCs inputs-rename and modules (both proposed, 14 open questions)
metadata:
  type: project
---

# 1. Initial Prompt

```
Let's discuss `import` syntax for this language. 

There are two type of *referring* to another module. First, is to import a function or constant from the others to use it. Second, is to "run" sub-module. 

For the first, see `IMPORT { calc_projectile_v_to_peak_at, s_to_t, motion_projectile, motion_linear, spring } FROM "./lib/fn.beat"` @/Users/intaniger/works/interactive-resume/apps/resume/beats/6.TA-duty.beat.


For the second: see an example at @/Users/intaniger/works/interactive-resume/apps/resume/beats/ride.beat

My proposal is: introduce two directive. The first one is `import`, and the second is `move <file>`

You can propose a better syntax. And there is still unresolved issue on how to deal with `static input` or `state` for a parent file that use `move`
```

Later, the order that produced the plans: "RFCs please".

# 2. What The Agent Understood

First model: a file is a function from inputs to a record, `move <instance> = "<path>" with {…}`
a required-name call. State passes by name, statics bind by hand.

# 3. What The Agent Did

Discussed in turns; recorded each pick in [[project-modules-import-move]]. Wrote
`.claude/tasks/inputs-rename.md`, `.claude/tasks/modules.md` and later
`.claude/tasks/nested-inputs.md`, three board rows, one decision page
(https://claude.ai/artifact/RzNkFnKyZ2Ej6VWmMCZN1a). No code, no test run, no commit. Moved
`implicit` from the rename plan to `modules` (a behaviour change; asked as inputs-rename OQ3).

# 4. What The Owner Changed Manually

No file edits. Picks, in the owner's words: "The result should be `(2) Flat`"; the syntax
`move "…" [as taDuty] with {…}`, "optional"; "`with { … }` can be grammatically optional";
`state` → `dynamic`, `static input` → `static`, contextual → `implicit`; "D1: no"; "D3: Also the
API as well."; "D2: no".

# 5. The Correct Understanding

`as` and `with` are optional; keys are flat with dots. `dynamic` and `implicit` fill by name and
`with` never binds them; `implicit` comes only from the host; a `static` comes only from `with`,
and reads literals and parent statics. The root declares every implicit. The rename reaches the
API.

# 6. Miscommunication

Three agent faults, found while writing the plans:
- Said a constant is read as `c()`. False since `state-to-outputs`: a zero-parameter `let` reads as
  a value (probed 2026-12-01). The source was a stale probe in a research document.
- Said no file used `move`, `with` or `as` as a name. The grep covered `examples/` and the ported
  corpus only. `e2e/features/interpolate.feature` uses `with` and `move`.
- Proposed `DynamicTooShort` and `inputWidth`. The first names the wrong thing (the whole record),
  the second is already a local in `src/compile.ts` with another meaning.

# 7. Next Steps

1. Wait for T3 on `inputs-rename`, then `nested-inputs`, then `modules` (build order).
3. Check `.claude/tasks/*.md` and the memory leaf for private material before any commit.

# 8. What Worked

A comparison with other languages (Scala `using`) moved the design: the owner took the split into
three input kinds from it. Concrete worked examples were asked for by name ("State in concrete
example").

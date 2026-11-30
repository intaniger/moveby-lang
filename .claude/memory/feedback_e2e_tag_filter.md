---
name: e2e-tag-filter
description: e2e/cucumber.mjs stays at `not @must-fail` — the owner dropped `not @bug` themselves and said keep it
metadata:
  type: feedback
---

The tag filter in `e2e/cucumber.mjs` reads `"not @must-fail"`, without `not @bug`.

**Why:** Twice the filter lost `not @bug` by accident (`ecca4c7`, `de55060`) and twice it was
recorded as a fault and restored. On 2026-11-30 the owner edited the filter the same way
themselves and, asked directly, said to keep their version: a filed `@bug` scenario should run
in the gate's main pass and go red there, not hide behind a filter.

**How to apply:** Never "repair" this filter back to `not @bug and not @must-fail`. When a new
`@bug` is filed, expect `npm run test:e2e` to fail on it until the repair; `expected-failures.mjs`
still demands every `@bug`/`@must-fail` scenario to fail in its own process. The board records
the same decision (`.claude/tasks/_index.md`, "Tag filter, owner decision 2026-11-30").

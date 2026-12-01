---
name: feedback-keep-the-guard-when-deleting
description: When a plan deletes code that gives a safety property or a cross-check, plan to keep the property, even with no caller today; do not port limits that refuse programs which run
metadata:
  type: feedback
---

When a plan deletes code, list each safety property and each cross-check that the code gives, and
recommend keeping them. "No caller uses it today" is not a reason to drop one. Limits that only
served the deleted design are different: do not carry them over when they refuse programs that run.

**Why:** on 2026-12-01, for `retire-runtime`, the agent recommended dropping the guard for foreign
bytecode, because no caller sends any. The owner picked the TypeScript port instead, then the
stricter field checks, then the check in `init` and `evaluate` too. The owner did not pick the
Rust size limits. The owner gave no reason in words.

**How to apply:** in a deletion or retirement plan, read what each test of the deleted code
compares, not only what it runs. `scripts/differential.mjs` also checked the compiler's read-sets
(`readsTest`), and the first draft missed it. Probe the safety claim with hand-built input before
writing it.

Related: [[feedback-open-questions-on-a-decision-page]], [[session-log-20261201-retire-runtime-plan]]

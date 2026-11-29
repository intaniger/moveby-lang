---
name: feedback-tests-from-a-case-catalogue
description: For behaviour tests the owner wants a written case catalogue that aims at every edge case, with two-way traceability
metadata:
  type: feedback
---

Derive behaviour tests from a written case catalogue, and aim it at every edge case. Walk each
area and each way an input can be wrong. Write what cannot be tested as `n/a` or a ranked gap,
never leave it out. Keep the catalogue and the scenarios traceable in both directions.

**Why:** on 2026-11-29, with the `cucumber-e2e` build order, the owner supplied a test-design
methodology from elsewhere and said: "keep in minds that the goal is to write tests that cover
EVERY POSSIBLE edge-cases." The methodology file is private: use its procedure, quote none of it.

**How to apply:** follow `e2e/METHODOLOGY.md`, the procedure adapted to this repo on 2026-11-30.
For a language change, add rows to `e2e/CASES.md` first, then scenarios.
Take expected values from the handbook, §10 or an owner ruling, never from a run of the code.
Probe hostile inputs (names a JS object inherits, deep and wide nesting, wrong host input): that
is where most of the defects were.

Related: [[feedback-ask-purpose-of-experiment]] (a design question wants one example, not full
coverage; this rule is for tests), [[project-public-origin-private-sources]]

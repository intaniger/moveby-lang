# Session log — 2026-11-29 — plan Cucumber as the end-to-end test system

## 1. Initial Prompt

```
Could you checkout to a new worktree, and setup https://cucumber.io/ as an end-to-end test system?
```

Second prompt, after the plan was written:

```
Read step vocabulary as text pasted: [File: pasted-text.txt; ...]

I want you to design and plan step for this project that do one thing, reusable, composable, and best suite to this project's domain.
```

## 2. What The Agent Understood

"Set up Cucumber" is a feature, so a plan comes before any install (`CLAUDE.md` §3.1). The design
forks were open, so the executive-order pattern (R8) did not apply. "End-to-end" can only reach the
TypeScript public API. No CLI exists, and nothing delivers bytecode to `runtime/`.

The pasted file is a generated step catalogue from another, private project. The owner wanted its
lessons applied to moveby-lang, not its content copied.

## 3. What The Agent Did

1. Created worktree `cucumber-e2e` from `76ebfe1`. Wrote `.claude/tasks/cucumber-e2e.md`
   (`proposed`). Asked OQ1–5. Read the cucumber-js docs on ESM, transpiling and configuration, and
   cited them as Tier 1.
2. Folded in OQ1–5 (T1, then T2): TypeScript steps on `src/` through `tsx` · the suite joins
   `npm run check` · the plan starts after `state-to-outputs` is `approved` · `features/`.
3. Read the catalogue. Kept four failure patterns and two working patterns, in abstract form only:
   - failures: feature-named sentences, multi-action sentences, two spellings for one meaning,
     vacuous checks;
   - working: one shared result slot, and one sentence per meaning.
4. Designed the vocabulary: 11 sentences in 13 registrations, and 5 world slots (`source`,
   `compiled`, `instance`, `frames`, `failure`). A `When` moves one lifecycle arrow (compile, init,
   draw). A `Then` reads one value. Frames are always named. Composition happens in Gherkin
   (`Background`, `Scenario Outline`). The test grammar gives `{f32}`, `{path}` and `{literal}`.
   `is` uses `Object.is` against `Math.fround`. Nine "fails loudly" rules cover typos, missing
   fields and failures nobody asserted.
5. Asked OQ6–7. Folded them in: the vocabulary is generated from doc comments and checked in the
   gate (a new Phase 3, so the plan has four phases) · `is about` allows half a unit of the last
   written digit.
6. On option (b), moved the plan to main's `.claude/tasks/`, then removed the empty worktree.
   Main had moved to `df70fb7`, with `state-to-outputs` `implemented`. Re-verified the plan against
   the shipped API: `draw(number[])`, `InitError.code`, and `EvaluateError` with no code. Corrected
   the stale `file:line` citations. Added the board row.

## 4. What The Owner Changed Manually

None.

## 5. The Correct Understanding

- The plan is `cucumber-e2e.md`, `proposed`, OQ = ∅, waiting on T3.
- `begin` also waits on `state-to-outputs` T9, which needs its eight deferred questions answered.
- Nothing is installed.
- Steps follow the owner's rule: each one does one thing, is reusable, is composable, and is named
  by the domain (program, frame, static input, compilation), never by a feature.

## 6. Miscommunication

None.

## 7. Next Steps

1. Get the owner's `approve` (T3) on `.claude/tasks/cucumber-e2e.md`.
2. Answer the eight `state-to-outputs` debt questions, so T9 can fire.
3. Cut a fresh worktree from main, then begin Phase 1 of `.claude/tasks/cucumber-e2e.md`.

## 8. What Worked

- Asking the owner at each fork with `AskUserQuestion`, then folding each answer in at once.
- Taking a private catalogue's lessons in abstract form. The plan quotes none of it, so the plan
  may go into the public repository.

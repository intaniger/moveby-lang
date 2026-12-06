# Session log — 2026-12-02 — publish-package decision queue and the fold

## 1. Initial Prompt

> Generates an artifacts for [publish-package.md](../../tasks/publish-package.md) OQs follow the pattern on [Moveby Decision Queue (2).md]

Then, after an interrupt and with the queue file attached to the thread:

> Explain [publish-package.md](../../tasks/publish-package.md) OQs follow the pattern on [File: Moveby Decision Queue (2).md]

Then the answers, as one paste:

> Q1: amend / Q2: `@i7r.tech/moveby-lang` / Q3: (b) / Q4: (b) / Q5: (a) / Q6: (a) / Q7: (b)

## 2. What The Agent Understood

The queue page is a view of the plan, not a second source. This harness cannot publish
claude.ai artifacts, so the page lives in the repository at
`../../tasks/publish-package-queue.md`. The pattern to follow is the moveby queue: counters,
an "answer these first" list, a words section, a diagram of where the questions sit, a queue
table, one card per question (context, a code or value example, costed lettered options, a
recommendation with its cost), and a copyable picks block. One pasted list of picks is one T1.

## 3. What The Agent Did

1. Read the plan and the moveby queue; read `package.json`, `src/evaluate.ts:51-56`,
   `src/fold.ts:15`, `src/compile.ts:21`, and the board row, for the cards' examples.
2. Wrote `../../tasks/publish-package-queue.md` (round 1, seven cards) and recorded the page
   in the board note. Presented the seven questions with the picks block in chat.
3. On the answers: checked Q2 first. npm's scope rules ("URL-safe characters, no leading dots
   or underscores") and npm's own `validate-npm-package-name` source pass
   `@i7r.tech/moveby-lang` with no error and no warning. Whether npm's organization form
   accepts the dot is not documented anywhere the agent can read; it went into the owner's
   checklist step 1 as a check only the owner can make in the npm UI.
4. Folded (T2): each question in the plan became its answer in place (§7.1); Decision gained
   item 5; phases 1–3 and the owner's checklist lost their conditional Q markers; References
   gained decisions 90–96 and the scope-rule sources.
5. Amended decision 56 in
   `~/works/interactive-resume/docs/engine-library/10-decisions.md` ("*Amended by 90*") and
   appended decisions 90–96; the Open section notes the round.
6. Updated the board row's write-set (the Q conditions are now definite) and the board note
   (answers, decisions, the collision with `instance-memory` now active, T3 waits).
7. Republished `../../tasks/publish-package-queue.md` as the record of round 1
   (feedback: artifact tracks the plan), with only the T3 block open.
8. Wrote this log and its MEMORY.md line.

## 4. What The Owner Changed Manually

The answers themselves, in one paste: Q1 amend; Q2 a scope the agent never offered,
`@i7r.tech`; Q3 (b); Q4 (b); Q5 (a) — not the agent's recommendation, (c); Q6 (a); Q7 (b). No
repository files were touched by the owner in this session.

## 5. The Correct Understanding

A decision page for a `proposed` plan follows the moveby queue pattern card for card. The
owner may answer outside the lettered options (Q2) — the pick is the pick, and the agent's job
is to verify feasibility from primary sources and fold, never to substitute its own
recommendation. One paste that answers every question is T1; the fold is T2; the approval is
still the owner's (T3), and R8 compresses T3+T4 only when the paste also says yes.

## 6. Miscommunication

None on the flow. One boundary worth keeping: the agent recommended (b), (a), (b), (c), (a),
(b) for Q2–Q7; the owner picked differently on Q2 (own scope), Q3 (b as recommended), and Q5
(a), not the recommended (c). All were folded as given. A recommendation is Claude's; every
decision is the owner's.

## 7. Next Steps

- Wait for the owner's T3 on `publish-package` (the picks block on the queue page holds it).
- On T3: pre-flight per the board (the `instance-memory` collision on `F` is now active; one
  plan waits), then `begin` phase 1 (`package.json` layout, `test/package.test.ts`, closes
  D21).
- Phase 3 carries the accepted Q6 cost: `src/evaluate.ts`, the `engines.mjs` expected output,
  and the B2 row.

## 8. What Worked

Reading the moveby queue as the template and lifting its structure card for card, so the
owner met a familiar page and answered in one paste. Checking npm's validator source before
folding Q2 turned a free-form pick into a verified, citable answer instead of an argument.

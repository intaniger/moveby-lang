# Session log — 2026-12-07 — publish-package build completed (Q8 answered, phases 2–4, verification)

## 1 · Initial Prompt

> Q8: (b)

One line, answering the fork the 2026-12-06 run stopped on (T10): **(b) ship `guide/api/` fresh,
`docs:api` in `prepublishOnly`**. It came in the thread whose standing executive order (R8,
2026-12-06) said "Do EVERY phase in one continuous run. Then do the VERIFICATION STAGE", with the
T10 stop as its only sanctioned exit — so the pick re-closed the fork (R8.1) and resumed the
order.

## 2 · What The Agent Understood

The answer was both a T1 answer and, with the standing order, the resumption of T3+T4: fold Q8
(b) into the plan (T2), OQ = ∅ again, then build phases 2–4 with the same standing deferral, then
the METHODOLOGY walk, then `implemented`. `guide/api/` would ship inside `guide/**`, rebuilt
fresh at publish.

## 3 · What The Agent Did

1. **Records**: decision 116 appended to `~/works/interactive-resume/docs/engine-library/
   10-decisions.md`; the queue page's round 2 marked answered; the board back to
   `in-progress:2`. RFC folded (T2): Q8 resolved in place, Decision and phase texts take the
   answer, phase 4's `prepublishOnly` gains `docs:api`.
2. **Phase 2**: `name` → `@i7r.tech/moveby-lang`; `LICENSE` (Apache-2.0) + `license`;
   description → the named-outputs text; `files` gains `guide`. README's 13 `docs/`+`e2e/` links
   → absolute; `guide/README.md`'s API line points at the shipped `guide/api/`. The private
   comments reworded to say the rule: the two `.claude/` paths, ~20 `OQ`/`D` ids, the owner
   citations, plus the `CLAUDE.md §10`/`commitment N` citations (same source-not-rule class,
   folded into Q7's sweep). Package test: scoped unpack path, scoped-name probes, the exact
   allowed set, the manifest pin, packed-README links, the `.claude` scan. Gate: 7/7, check
   green. Four controls red (stray `files` entry; old description; dangling README link; injected
   `.claude` line), each restored.
3. **Phase 3**: the pin test reads the packed `out/src/index.js` and matched the RFC's 24 names
   both ways (probe first: exact). D22 fixed: `InitError` → `path`, `name` left alone; the wasm
   twin and three `name` assertions moved; the named test added; `NA-02` + the requirement map
   amended; `engines.mjs`'s expected output updated; guide B2 removed; `guide/api/` regenerated.
   Two test faults found and fixed (see §6). Gate: 402/402 touched files, check green. Two
   controls red (bogus export; constructor flipped back).
4. **Phase 4**: `prepublishOnly` = `build && docs:api && check`; the order pinned from the packed
   manifest; `CLAUDE.md` §10's test table gains the package command. Gate: 9/9, check green. One
   control red (`check` before `build`).
5. **Verification stage (T7)**: the §1→§7 walk. No language form. New CASES area "The npm
   package": PKG-01..10 `n/a` naming their vitest tests, PKG-11 gap P3. No new sentence.
   Traceability table; NA-02/requirement-map amendments; disagreements recorded; 11 negative
   controls listed; 3 test-design findings. Catalogue-count finding: a `PKG-GAP-01`-style id is
   invisible to `cases:check` (GAP-06's quirk) — the gap row is `PKG-11`.
6. **T7 `implemented`**: final gate 532 vitest + 1734 scenarios ×2 + 551 rows (412 covered) + 43
   expected failures + 16 vocabulary, all green on Node 24.11.1.

## 4 · What The Owner Changed Manually

None. The only owner input was the Q8 pick itself. Everything is uncommitted on `d694e20`,
together with the inherited `math-stackify` work (separate plan, `implemented`, no commit
ordered there either).

## 5 · The Correct Understanding

Q8 (b) means the tarball is deterministic *at publish*, not at every pack: `guide/api/` may be
absent, stale, or fresh during development (the allowed list admits it either way), and
`prepublishOnly` is what makes the published copy fresh. The cost is build-machine weight
(~77 files, ~1 MB unpacked per install), never served-site bytes — nothing imports `guide/`.

## 6 · Miscommunication

Two agent-side faults, both caught by the tests the phases built:

- The D22 test first expected `name` to be `'InitError'`. A subclass that never sets `name`
  keeps `'Error'` — exactly what `DrawError` already prints. Decision 95's "stops overwriting
  `name`" means the default stays. Test corrected, code unchanged.
- The phase-2 C4 control injected a `.claude` line into `src/fold.ts` and its restore never ran
  (the script backed up two of the three files it touched). The packed-file scan itself caught
  the residue on the next run — the check doing its job. The later controls back up every file.

Root cause of both: writing the expectation from the fix's intention instead of from JavaScript's
actual behaviour, and a restore script narrower than its mutation. No owner miscommunication.

## 7 · Next Steps

- Owner: the review (T8), then the four `D` questions, then T9. After approval, the checklist in
  `publish-package.md`: scope check on npm, remove `"private": true`, `npm publish --dry-run
  --access public` (read the file list), publish, tag `v0.1.0`, update `guide/installation.md` to
  `npm install`, tell moveby (its `moveby-build` plan switches the dependency).
- `instance-memory` may now take `F` (`src/evaluate.ts`): this plan's collision ended.
- D23 (browser entry point, guide B5) stays open, non-goal.

## 8 · What Worked

- Measuring the 24-name pin against the built package before writing the test — the RFC's list
  was exact, and the probe proved it in seconds.
- Reading the packed manifest (not the repo's) for the phase-4 order pin: what ships is what is
  pinned.
- The scan-as-its-own-control: NC8's residue was caught by the same test the residue was meant to
  validate — the strongest possible demonstration that PKG-06 can fail.
- Folding the `CLAUDE.md`/`commitment` citations into Q7's sweep instead of leaving them: the
  `.claude` scan tests a path string, but the rule ("say the rule, not the source") reads on both.

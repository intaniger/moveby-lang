# Session log — 2026-12-06 — publish-package build (stopped at T10)

## 1 · Initial Prompt

> **TAKE-OFF CLEARANCE + EXECUTIVE ORDER (@CLAUDE.md §4.3 R8):** build publish-package.md Do EVERY
> phase in one continuous run. Then do the VERIFICATION STAGE. Only then is the work done.
>
> # NOTAM (YOU)
> Keep these in mind the whole time: @PRINCIPLES.md · @CLAUDE.md §10 (commitments, craft rules) ·
> the @.claude/FOUNDATIONS.md cards the RFC cites.
>
> # PRE-FLIGHT (if any check fails, STOP and report)
> - The RFC's Open Questions say *None* (R8.1). If not, STOP. Never pick an option yourself.
> - The RFC's board row has no live write-set collision. Set it to `in-progress:1`.
>
> # T5 WAIVER (comprehension only; §4.3 R3 + R8)
> - Standing deferral: do NOT pause for comp ✓. At each phase boundary, still WRITE the ≤3-line
>   question into the board debt D. Never answer it yourself.
> - test ✓ is NEVER waived. `npm run check` must be green before every `verified:N`. If it is red,
>   loop on T5' and fix it. Never skip it.
> - If you find a design flaw, STOP. Move the RFC back to `proposed` (T10) and report. Do not build
>   around the flaw.
> - In every other case, do NOT stop and ask until the last phase AND the verification stage are
>   done.
>
> # VERIFICATION STAGE (after phase K, before `implemented`) — §1→§7 of METHODOLOGY, vocabulary
> only, rows first, one scenario per row, §1 sources for every value, negative controls, §5 for
> defects, §7 closure.
>
> # DONE = cases:check ✓ · test:expected-failures ✓ · check ✓ (+ build/differential/runtime if
> R/V/E touched) · board `implemented` with every deferred question in D · one consolidated RFC
> status section · session log + MEMORY.md line · report.

## 2 · What The Agent Understood

The RFC was complete and well-formed: Q1–Q7 answered and folded, OQ = ∅, four phases, measured
facts. The executive order compressed T3+T4, so the build would run all four phases and the
METHODOLOGY walk without pausing, booking each comprehension question into `D`. Phase 2's guide
shipping was a solved detail: `files` gains `guide`, npm packs what `files` names, done.

## 3 · What The Agent Did

1. Pre-flight: OQ = ∅ confirmed (Q1–Q7 folded 2026-12-02); no live collision (`instance-memory`
   `proposed`); baseline `npm run check` green on Node 24.11.1 (1734 scenarios ×2, 540 rows, 43
   expected failures, 16 vocabulary). Board → `in-progress:1`. FOUNDATIONS.md does not exist and
   the RFC cites no cards — vacuous.
2. **Phase 1 built**: `main`/`exports` → `out/src/…`; `build` = clean + langium:generate + tsc +
   `cp src/parse-worker.mjs out/src/`; `files: ["src", "out/src"]`; new `test/package.test.ts`
   (build + `npm pack` into a scratch folder, unpack as `node_modules/moveby-lang`, symlink
   `langium`, no network) with the four named tests; `vitest.config.ts` comment rewritten (alias
   stays); B1 closed across the guide (troubleshooting + the three pages that cited it);
   `installation.md` imports by name after a folder install. First run failed on its own unused
   imports — `npm run build` compiles `test/**` too; fixed. Gate: package tests 4/4, `npm run
   check` green → `verified:1`, question booked in `D`.
3. Negative controls, each red then restored: build copy → `out/` (D21's exact symptom, and proof
   that 60 deep engages the worker in plain node); `exports` default → `./out/index.js`;
   `.claude` in `files`; a shipped `.d.ts` naming `WebAssembly` → `Cannot find namespace`.
   Finding: a wrong `exports["."].types` pointer is masked by TS fall-through to the `default`
   condition's sibling `.d.ts` — the types test pins the shipped `.d.ts` files, not the pointer.
4. **Phase 2 started at step 2** (Q4 (b), the guide links): fixed the four `../docs/` links
   (`language-tour`, `many-files`, troubleshooting B3 → in-package targets;
   `guide/README.md` names the repository). Found the fifth out-of-guide link
   (`loading-the-module.md` → `../README.md`) resolves inside the package and stays.
5. **Found the design flaw**: any `files` entry under a directory packs the directory wholesale
   on npm 11.6.2 — `guide`, `guide/*.md`, `guide/examples`, `guide/README.md` alone, all pack
   `guide/api/` (77 files, git-ignored TypeDoc output); `.npmignore` and `!`-negated patterns
   don't exclude it; `.gitignore` removes nothing from a `files` entry (`out/src` ships). The
   on-disk `guide/api` is stale (2026-12-01 18:48, no `verify`/`VERIFY_CODES`). Tarball contents
   would depend on whether `docs:api` had run — the exact pinned list cannot hold.
6. **T10**: stopped. `package.json` restored to the exact phase-1 state (verified by diff); no
   LICENSE, name, description, rewording, or exact-list test built. RFC revised in place: the
   measurement added to Context, Q8 written with three options and costs, phase-2 step 2 points
   at it. Board → `proposed` (2 of 4, T10) with the record. Final `npm run check` green on the
   stopped tree.

## 4 · What The Owner Changed Manually

None. Everything in the tree is this session's work, uncommitted on `d694e20`.

## 5 · The Correct Understanding

`npm pack` on npm 11.6.2 cannot ship part of a directory: an entry under `guide/` promotes the
whole `guide/`, and no ignore mechanism reaches inside a `files` entry. A plan that says
"`files` gains `guide`, a test pins the list" only works if every file under `guide/` should
ship. `guide/api/` — generated, git-ignored, stale on this disk — must be excluded by design
(moved out of `guide/`), shipped fresh (`docs:api` in `prepublishOnly`), or guarded only by the
exact-list test going red plus a checklist step. That pick is Q8, and it is the owner's.

## 6 · Miscommunication

The RFC's phase-2 step assumed `files` entries and the ignore rules compose (its comprehension
question asks "which file the `.gitignore` line `out/` would have removed" — the true answer is
"none"). The measurement that would have caught it (`npm pack --dry-run` with `guide` in `files`,
while `guide/api` exists on disk) was not in the plan's Context table. No conflict with the
owner; a missing measurement, found at build time, exactly the case the order's T10 clause covers.

## 7 · Next Steps

- Owner answers **Q8** (a: move TypeDoc out of `guide/`, write-set grows to `typedoc.json` +
  `.gitignore` · b: ship `guide/api/` fresh via `prepublishOnly`, tarball +77 files · c:
  exact-list test + checklist step, fail-quiet at publish time).
- Agent folds the answer (T2), re-approves (T3), resumes the build at phase 2 (T4) — phase 1
  stands as `verified:1`; its `D` question stays owed.
- Then phases 3 (pin the 24 exports; fix D22: `InitError.path`), 4 (`prepublishOnly` +
  `CLAUDE.md` §10 test table + owner checklist), the METHODOLOGY verification stage, and
  `implemented` (T7).

## 8 · What Worked

- Measuring before believing: every exclusion mechanism (`.npmignore`, `!` patterns, sub-path
  entries) was tried against a real `npm pack --dry-run --json`, so the flaw report carries five
  measured variants, not an inference.
- Restoring each negative control by exact diff and re-reading the diff caught the one restore
  that did not take (`"guide"` left in `files` after the last trial).
- `test/package.test.ts`'s build-from-scratch `beforeAll` doubles as the harness for the
  controls: pointing the build's copy step back at `out/` reproduced D21's symptom through the
  user path, not a unit stub.

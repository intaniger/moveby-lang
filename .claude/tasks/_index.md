# Board

The single source of truth for scheduling state. Plan documents in `.claude/tasks/` hold prose
only — never a status. See `CLAUDE.md` §4 for the state machine and §3.4 for the write-set.

Surface ids are defined in `CLAUDE.md` §10 under **Surfaces**.

| plan | status | priority | phase | deps | writes | debt `D` |
|------|--------|----------|-------|------|--------|----------|
| [state-to-outputs](state-to-outputs.md) | `implemented` | 1 | 8 of 8 | — | `G` `g` `C` `F` `R` `V` `E` `T` `D` `X`; ph8 also `CLAUDE.md` §10 + `docs/02-language.md` + `README.md` | ph1 (VOID, owner 2026-12-01, `retire-runtime` OQ5; closed at its ph8, 2026-12-01): which `Program` field names the function a run starts from, and why Proof B needs no change · ph2: which `LoadState` index a static input gets, and what the host passes on each call · ph3: why the leaf name `tree_1.z` cannot collide with a user name · ph4: the call graph of one cross-object read, and where the cycle check sees it · ph5: the shape of a leaf with two `WHEN` blocks, for one given input · ph6: where an entry's `at` comes from, and what moveby does with it · ph7 (VOID, same ruling; closed at `retire-runtime` ph8): where `$kind` and `$args` come from, and why Rust gives neither · ph8: the §10 sentence that changed, and the commitment it amends |
| [wasm-backend](wasm-backend.md) | `implemented` | 2 | 9 of 9 | state-to-outputs; ph9 on `leaf-memo` ph1 (met: `implemented`) | `W` `F` (`src/index.ts` + the record helper and the `snapshots` report helper in `src/evaluate.ts`) `T`; ph5 also `C` (`src/compile.ts`, `Manifest.blocks` only) + `A` (`DELTA-21`/`DELTA-24`) + `docs/02-language.md` + `delta.md` (its `snapshots()` lines); ph7 also `F` (new `src/math.ts`, the `Sin` `Cos` `Exp` `Pow` arms) + `A` (moved pins) + `D` (regen) + `CLAUDE.md` §10 + `docs/04`, `docs/06` + `README.md`; ph8 also `CLAUDE.md` §10 + `README.md` | ph1: `out field y = 14` holds its value in `out[]` — which four bytes does `f32.const 14` write, at which address, and how does the host find that address from the host table? · ph2: at a `JumpIfFalse`, before emitting anything `toWasm` reads two jump targets — which instruction must sit at `JumpIfFalse.target − 1`, and which range of instructions becomes the `else` arm of the emitted `if`? · ph3: a static input sits in one region of `$memory` and a snapshot slot in another — which byte does `$init` write, and why does `$fill` never write that byte? · ph4: `tree_1.z` reads `tree_1.y` — which function does `$fill` call first, which instruction inside it enters `tree_1.y`, and how many times does `tree_1.y`'s code run in one frame where both leaves' reads changed? · ph5: `WHEN time > 1 { y = delta time }` rises at `time = 5` — which memory cell does the step write, which instruction in `y`'s leaf reads it, and what value is still in that cell after `$reset`? · ph6: `clamp(sqrt(-1), 0, 1)` lowers to `f32.max`, a `local.set`/`local.get` of `hi`, then `f32.min` — which instruction first holds the NaN, why is the result not `0`, and which `f32.max` rule would have to change for it to be? · ph7: `sin(2^30)` — which path of `__rem_pio2f` runs, why does the list hold no `loop` for `goto recompute`, and which bits would a fused multiply-add in the reduction step change? · ph8: `$sin` in the module and `sinf` in `evaluate` run one list — which rounding rule makes `f32.demote_f64` and `Math.fround` agree, and name one operation that, added to the list, could make two engines differ in the last bit? · ph9: static input `k` sits in `in[n]` with no `last[]` word — which instruction makes a leaf that reads `k` run in the first `$fill` after `$init`, and if a host writes 0 into `out[]` of a leaf whose reads did not change, what does the next `draw` give for that leaf? |
| [cucumber-e2e](cucumber-e2e.md) | `implemented` | 3 | 4 of 4 | dep waived by owner 2026-11-29 | `A` (`e2e/**`) · `package.json` · `package-lock.json` · `tsconfig.json` · `CLAUDE.md` §10 · `README.md` | ph1 (`bdff09b`): a scenario compiles, then states a new `Given the program:`, then draws a frame — which slot is empty at the draw, and which message do you read? · ph2 (`a7f5a23`): `ramp` at s=400 says `is about 404.175` — which values pass, and what would `is 404.175` demand? · ph3 (`87125b5`): you add a registration with a full doc comment and run only `npm run test:e2e` — what passes, and which command goes red? · ph4 (`0b9829f`): you repair D3 in `compile.ts` and change no test — which `npm run check` step goes red, and why? |
| [interpolate](interpolate.md) | `implemented` | 4 | 3 of 3 | dep waived by owner 2026-11-30 | `G` `g` `C` `T` `X` `D` (regen) `A`; ph3 also `docs/02-language.md` + `README.md` | ph1: for `interpolate position: 20..20 -> 100..200` at position 20, what is `u`, which of the three arms runs, and why? · ph2: set `wobbly`'s `stretch` to 1: what does `0..1 -> 0..100 [wobbly]` give just before 1 and at 1, and which emitted test decides the second? · ph3: port `AT sign - 40m` … `SPRING(to 5) OVER 10m PRESET stiff` with `sign.s = 100`: which two input bounds do you write, and what moves differently if you leave the factor out? |
| [leaf-memo](leaf-memo.md) | `implemented` | 5 | 3 of 3 | — | `C` `F` `T` `A`; ph2 also `docs/06-runtime.md` + `docs/04-bytecode.md` + `CLAUDE.md` §10; ph3 `E` `D` + `runtime/src/lib.rs` | ph1: for `MEMO-24`'s `y = if a > 0 then 0 else b`, which slots are in `y`'s read-set, and which frame would show a stale `y` if `readSets` stopped at the first `JumpIfFalse`? · ph2: if the seed put every leaf's stored value into the memo, changed leaves too, what would `o.v` be in `PURE-01`'s frame "c", and which of its checks goes red? · ph3 (VOID, owner 2026-12-01, `retire-runtime` OQ5; closed at its ph8, 2026-12-01): `Verified::reads` walks the code and reads no set from `Program`. If its walk skipped `Call`, what would `reads(walk)` give for `examples/delta.moveby`, and what would a host that trusts it keep stale? |
| [mod-pi-tau](mod-pi-tau.md) | `implemented` | 6 | 3 of 3 | — | `G` `g` `C` `R` `V` `E` `F` `T` `A` `X` `D` (regen); ph3 also `docs/02-language.md` + `docs/04-bytecode.md` + `docs/08-recipes.md` + `README.md` | ph1: for `(time + phase) % period` below zero, which branch of the TS arm runs — and what does the triangle give if the arm returned `r` instead of fixing it? · ph2: what does a parameter named `tau` give, and why is its check not the builtin rule at `src/compile.ts:444`? · ph3: why is `-1 % 3` equal to 2, and which oscillator breaks if it were −1? |
| [delta](delta.md) | `implemented` | 7 | 6 of 6 | — | `G` `g` `C` `F` `T` `A` `R` `V` `E` `D` `X`; ph6 also `CLAUDE.md` §10 + `docs/02`, `04`, `05`, `06` + `README.md` | ph1: what `delta time` gives on the second frame after a falling edge · ph2: which block runs first when the second block in the file feeds the first · ph3: which slots `step` writes for a block that is off · ph4: why `position - 50` and `delta position` differ under `position > 50` · ph5: what `snapshots()` gives after a falling edge · ph6: which two frames of one program can differ for the same `state` |
| [fold](fold.md) | `implemented` | 6 | 5 of 5 | — | `C` (`src/compile.ts` + the new `src/fold.ts`) `T` `A` `D` (regen every phase); ph1 also `CLAUDE.md` §10 (commitment 7 + surface `C`); ph5 also `docs/03-compiler.md` + `docs/04-bytecode.md` + `docs/09-roadmap.md` + `README.md` + the `src/index.ts` header comment + the commitment-7 lines of `leaf-memo.md` and `wasm-backend.md` | ph1: for `(2 + 3) + position`, is `Push 5` emitted before or after `LoadState 0`, and which rule of `fold.md` forces the order? · ph2: in `let k = 4 + 3 in k * 2`, the `StoreLocal` leaves the code. What makes that safe, and what breaks when one binding can store twice? · ph3: `let f x = x * 2`, then `f(position)`. Why does the call stay? · ph4: `x + 0` stays. Name one value of `x` for which `x + 0` is not `x`. · ph5: a program has one `let`, called once with a constant argument, and nothing else calls it. Which function leaves `funcs`, and why does no index in `outputs` move? |
| [vscode-extension](vscode-extension.md) | `implemented` | 8 | 1 of 1 | — | `S` `T` (`test/editor.test.ts` only); ph1 also `CLAUDE.md` §10 + `.gitignore` | ph1: in `moveby.tmLanguage.json`, the `builtins` rule sits before `function-call` — what color does `sin(30)` get, and which rule would win if the two swapped? |
| [vscode-lsp](vscode-lsp.md) | `implemented` | 7 | 3 of 3 | all deps met | `S` `T` (`test/editor.test.ts`); ph2 `C` `F` `T` (`test/compile.test.ts`); ph3 also `package.json`+`package-lock.json` | ph1: the outline and completion both read `scanDeclarations` — clicking the outline entry for `bird` selects which characters, and which provider consumes `objects[].properties`? · ph2: `out field y = wave(1)` links the `wave` call before `wave`'s own body links its parameter. Which unit order puts the call's link first, and which branch of the bare-name walk gives a state field kind `input`? · ph3: find-references on the property `y` of `object bird = …` returns only itself, although `WHEN … { bird.y = … }` names it. Which entries of the links carry that WHEN write, and why? |
| [instance-memory](instance-memory.md) | `proposed` | 9 | 0 of 2 | — | `F` (`src/evaluate.ts`) `T`; ph2 `docs/06-runtime.md` + the instance lines of `leaf-memo.md` and `delta.md` (the Rust phase and `E` `D` removed by `retire-runtime` ph9) | — |
| [inputs-rename](inputs-rename.md) | `implemented` | 10 | 2 of 2 | — | ph1 `G` `g` `C` `X` `A` `T` `S` + docs + `CLAUDE.md` §10; ph2 `C` `F` `W` `R` `V` `E` `D` (regen) `A` `T` `S` + docs + `CLAUDE.md` §10 | ph1: you compile `dynamic { a, b }`, `using { c, d }`, and one `WHEN` block whose value names `delta a` — in `LoadInput(i)`, which `i` reads `d`, and which `i` holds the snapshot of `a`? · ph2: a host calls `init` with no value on a program `using { k }`, and then calls `draw([])` on a program `dynamic { s }` — which stable code and which message does each call give? |
| [nested-inputs](nested-inputs.md) | `implemented` | 11 | 3 of 3 | inputs-rename (met) | ph1 `G` `g` `C` `T` `A` `S` (outline); ph2 `G` `g` `C` `F` `W` `T` `A` + `docs/02-language.md` + `README.md` + `CLAUDE.md` §10 (kinds as calls); ph3 `F` `W` `T` `A` (support + steps) + docs + `README.md` + `CLAUDE.md` §10 | ph1: `dynamic { time, camera { x, y } }` — which slot does `camera.y` get, and what is its name in the bytecode? · ph2: a program has `object s = text("T")`, and the owner adds `object a = image(p)` above it — which number does each `$kind` hold now, and what does the host read to find out? · ph3: the host calls `draw({ camera: { x: 5 } })` on `dynamic { camera { x, y } }` — what does the call give, and what names the fault? |
| [modules](modules.md) | `implemented` | 12 | 5 of 5 | inputs-rename, nested-inputs (both met) | `G` `g` `C` (+ new `src/modules.ts`) `F` `W` `A` `T` `S` (cross-file links) + `src/parse-worker.mjs` + docs + `CLAUDE.md` §10 (`D` removed: retired by `retire-runtime`) | ph1: `lib.moveby` has `let helper x = x+1` and `let f x = helper(x)`; the root imports `f` and declares `let helper x = x+100`. What is `f(1) + helper(1)`, and which map gives each call its target? · ph2: the root holds `object a`, `move "./p.moveby"`, `object z`; `p` holds `move "./q.moveby"` then `object p`; `q` holds `object q`. What is the key order of a frame, and which function decides it? · ph3: the root has `move "./a.moveby" as x`; `a` has `move "./b.moveby"`; `b` has `move "./c.moveby" as y`; `c` has `out field v = 1`. What is the key, and why does `b` add nothing to it? · ph4: the root has `move "./act.moveby" with { k = s + 1, s = 10 }`, and `act` has `move "./part.moveby" with { k = s }`. Which value does `part`'s `k` hold, and which line gives it? · ph5: `scene.moveby` has `import { ramp as lane } from "./lib.moveby"` and calls `lane(1)`. Go-to-definition on `lane` opens which file and position, and which field of the link says so? |

`publish-package`: **Executive order 2026-12-06 (R8):** "build publish-package.md. Do EVERY phase in
one continuous run. Then do the VERIFICATION STAGE." T3+T4 compressed, standing deferral over every
phase (T5 waiver, comprehension only), then the verification stage. Pre-flight: OQ = ∅ passes
(Q1–Q7 answered and folded 2026-12-02); no live collision (`instance-memory` is `proposed`, no plan
mid-phase); baseline `npm run check` green on Node 24.11.1 before any edit (1734 scenarios ×2
backends + 540 rows (412 covered) + 43 expected failures + 16 vocabulary). `proposed →
in-progress:1`. `test ✓` at every boundary; each comprehension question booked into `D`. The agent
never publishes; `"private": true` stays until the owner's checklist.
Phase 1 built 2026-12-06: `main`/`exports` → `out/src/…`, `build` = clean + generate + tsc + copy
the worker to `out/src/`, `files: ["src", "out/src"]`; `test/package.test.ts` (build + `npm pack` +
unpack into a scratch `node_modules/moveby-lang` + symlink `langium`, no network) with the four
named tests; the `vitest.config.ts` comment rewritten (the alias stays: samples run from `src/` so
a test run needs no build); B1 closed in the guide (troubleshooting row and Known-issues entry gone;
the three pages that cited B1 — README, quick-start, compiling — reworded in the same change);
installation.md imports by name after `npm install ../moveby-lang`, build line states the clean.
Negative controls, each red then restored: the build copy pointed back at `out/` → the 60-deep test
red with D21's exact symptom (and it proves 60 deep engages the worker in plain node); `exports`
default back at `./out/index.js` → loads-by-name red; `.claude` added to `files` → private-path red
(`expected 'package/.claude/tasks/_index.md' to be undefined`); a shipped `.d.ts` naming
`WebAssembly` (which does not ship) → the consumer check red with `Cannot find namespace
'WebAssembly'`. Test-design finding: a wrong `exports["."].types` pointer is masked — TypeScript
falls through to the `default` condition's sibling `.d.ts` — so the types test pins the shipped
`.d.ts` files themselves, not the pointer; recorded for the verification stage. Gate: vitest
package 4/4, then `npm run check` green on Node 24.11.1. `verified:1` on the test gate alone
(deferral), the question booked in `D`, then `in-progress:2`.
Phase 2 stopped at its step 2 (T10, 2026-12-06): a **design flaw in the plan.** Measured on npm
11.6.2: a `files` entry under a directory packs the directory wholesale — `guide`, `guide/*.md`,
`guide/examples`, even `guide/README.md` alone each pack all 107 guide files including the 77 of
`guide/api/`, the git-ignored TypeDoc output; `.npmignore` and `!`-negated patterns do not
exclude it; the `.gitignore` lines remove nothing from a `files` entry (`out/src` ships). The
tarball's contents would depend on whether `docs:api` had run on the publishing machine, and the
copy on disk (2026-12-01 18:48) is stale — its pages do not mention `verify`/`VERIFY_CODES`,
exported today. The plan's "a test pins the list of packed files" cannot hold as written.
**`proposed` (T10); Q8 written into the RFC with the three options and their costs; the build
waits on the owner.** Phase 1's work stands. The four phase-2 link fixes (Q4 (b),
owner-decided, correct under every Q8 option) are in the tree: `language-tour`, `many-files` and
troubleshooting's B3 no longer link `../docs/`, `guide/README.md` names the repository, and
`loading-the-module.md`'s `../README.md` link resolves inside the package and stays. Nothing of
phase 2's steps 1, 3, 4 built: no LICENSE, no name, no description, no comment rewording, no
exact-list test. The four `../docs/` links the RFC counted as five: the fifth is
`loading-the-module.md` → `../README.md`, which resolves inside the package.
**Q8 answered 2026-12-06 (T1): (b) — decision 116.** Folded (T2): `guide/api/` ships,
`prepublishOnly` runs `build`, then `docs:api`, then `check`; the allowed list admits all of
`guide/**`. OQ = ∅. The standing R8 order compressed T3 with T4 again on the owner's menu pick,
and the build resumed at phase 2 the same session.
Phase 2 built 2026-12-07: `name` → `@i7r.tech/moveby-lang`, `license` + `LICENSE` (Apache-2.0),
`description` rewritten to the named-outputs form, `files` gains `guide` (`guide/api/**` ships
inside it, Q8 b); `README.md`'s 13 `docs/`+`e2e/` links made absolute to the public clone URL,
`guide/` links stay relative; `guide/README.md`'s API line now points at the shipped `guide/api/`;
the private comments reworded to state the rule (the two `.claude/` paths, ~20 `OQ`/`D` ids, the
owner citations, and the `CLAUDE.md §10`/`commitment N` citations — the same source-not-rule
class, folded into Q7's sweep); `test/package.test.ts` unpacks to
`node_modules/@i7r.tech/moveby-lang`, probes import the scoped name, and gains the four named
tests (the allowed set replaces the phase-1 private-path test). Gate: vitest package 7/7, then
`npm run check` green on Node 24.11.1. Negative controls, each red then restored: `CLAUDE.md`
added to `files` → allowed-set red; the old description restored → license/description red; a
dangling `guide/` link in README → packed-README-links red; a `.claude` citation in
`src/fold.ts` → the scan red. `verified:2` on the test gate alone (deferral), the question
booked in `D`, then `in-progress:3`.
Phase 3 built 2026-12-07: the export pin (`the export names are the pinned list`) reads the
packed `out/src/index.js` itself and matches the RFC's 24 names both ways; D22 fixed — `InitError`
carries `path` and leaves `name` at the default `Error` (decision 95), the wasm twin and three
`name` assertions moved to `path`, the named test `init: a missing using value gives an
InitError with path` added, `NA-02` amended (`path` names the leaf; the handbook `docs/02` already
stated the path), `engines.mjs`'s expected output on `guide/running.md` updated, guide B2
removed, the stale `guide/api/` regenerated by `docs:api`. One T5' self-loop, both halves test
faults: the new test first expected `name` to be `'InitError'` — a subclass that never sets it
keeps `'Error'`, as `DrawError` already shows — and the C4 control's injected `.claude` line had
survived its restore (the backup covered only two of the three files), which the packed-file scan
itself caught. Gate: the four touched vitest files 402/402, then `npm run check` green. Negative
controls: a bogus export → pin red (`no export outside the pin`); the constructor flipped back to
`name` → the D22 test red. `verified:3` on the test gate alone (deferral), the question booked in
`D`, then `in-progress:4`.
Phase 4 built 2026-12-07: `prepublishOnly` = `npm run build && npm run docs:api && npm run check`
(Q8 b — a stale `out/` and a stale `guide/api/` cannot reach the registry);
`the publish script rebuilds before it checks` pins the three steps in order from the packed
manifest; the §10 test table gains the package command. Gate: package 9/9, then `npm run check`
green. Negative control: `check` moved before `build` → red (`expected [ 'npm run check', …(2) ]
to deeply equal [ 'npm run build', …(2) ]`), restored. `verified:4` on the test gate alone
(deferral), the question booked in `D`.
**Verification stage, 2026-12-07 (T7):** the METHODOLOGY §1→§7 walk, rows first. No language form,
so §2.1 and §3.12 have no card; the §3 matrix walk found the host-input rows already held
(IN-05..07, IN-12, NEST-15 for the missing using value; GAP-04 closed) and the property rows not
expressible (NA-02). New area **"The npm package"**: PKG-01..10 `n/a` naming their vitest tests,
PKG-11 gap P3 (no test runs the whole `prepublishOnly` chain — the owner's dry-run step is the
human check); no new sentence, the vocabulary holds at 16. The catalogue's requirement map and
NA-02 amended to the fixed shape. Traceability table maps each phase's gate to its rows. No new
defect; D21 (ph1) and D22 (ph3) closed; D23 stays open (non-goal, guide B5). Disagreement
recorded: `docs/02` already said "the leaf's path" while the code carried it in `name` — resolved
in the code's favour by decision 95. Eleven negative controls (NC1..11), each red where it had to
be and restored; three test-design findings recorded (the masked `types` pointer, `name` stays
`'Error'` on a subclass, and NC8's restore miss that the scan itself caught). One catalogue-count
finding: a `PKG-GAP-01`-style id is invisible to `cases:check` (GAP-06's quirk), so the gap row is
`PKG-11`. Final gate on the final tree: 532 vitest + 1734 scenarios ×2 backends + 551 rows (412
covered) + 43 expected failures + 16 vocabulary. **`implemented` (T7). T8, then T9, wait on the
owner: four questions in `D`, none answered.** No commit ordered. The owner's checklist (after
review): scope check, remove `"private": true`, `npm publish --dry-run --access public`, publish,
tag `v0.1.0`, update `guide/installation.md` to `npm install`, tell moveby.

`modules`: written 2026-12-01 from the owner's decisions on the decision page
(RzNkFnKyZ2Ej6VWmMCZN1a, mirrored in memory leaf `project_modules_import_move.md`). OQ1–15
answered and folded; OQ = ∅. **Executive order 2026-12-01 (R8):** T3+T4 compressed, standing
deferral over every phase, then the verification stage. Pre-flight at 16:40: OQ = ∅ passes;
no live collision (no other plan is mid-phase; the only dirty files are `retire-runtime`'s
planning documents, outside this write-set); baseline `npm run check` green on Node 24.11.1
before any edit. `proposed → in-progress:1`. Standing deferral holds; `npm run check` at every
boundary; each comprehension question is booked into `D`. No commit ordered.
**Taken over 2026-12-01 17:00.** The first build run (thread "Modules Build With E2E Verification")
failed at 16:57 with phase 1 half written. The owner sent the same order again in a new thread. A
"Background task completed" run was still queued on the failed thread; it was cancelled, so one
writer holds this tree. Pre-flight again: OQ = ∅; no other plan mid-phase. The inherited tree was
red (3 vitest, 26 scenarios on each backend). Its `compile.ts` was rebuilt from `HEAD`; its
grammar, editor words and doc lines were kept.
Phase 1 built: `resolve` on `compileSource`, a loader that finds paths by lexing (so the deep-stack
thread has every text), `src/modules.ts` (the file graph), one view per file, `import` with `as`,
the read rule taken from the resolve results, e2e compile step with a disk resolver over
`e2e/files/`, DIAG-16 changed, NA-09 rewritten. Gate: vitest `modules: import` green, then
`npm run check` green. `verified:1` on the test gate alone (deferral), then `in-progress:2`.
Phase 2 built: `move` in the grammar; instances in `src/modules.ts`, outputs and `WHEN`s in
place of the `move` line; a view per instance; dynamic by name from the root; the namespace
check over what moves bring up; `delta` ordinals over the expanded program; manifest `at` per
file and `instance` on a named block. INT-31's function renamed; DIAG-08 gains 14 `move` rows.
Gate: vitest `modules: move` 11/11, then `npm run check` green (413 TS + 1532 scenarios ×2).
`verified:2` on the test gate alone, then `in-progress:3`.
Phase 3 built: `move … as`, flat keys, reads by path (the `instance` link kind), the `WHEN`
diagnostic for a child output, one namespace for move names and outputs. `e2e/`: both first-dot
splits take the whole key first, and the `{path}` parameter type takes any depth (the RFC names
only the two splits). DIAG-08 gains 14 `as` rows. Gate: vitest `modules: as` 11/11, then
`npm run check` green (424 TS + 1546 scenarios ×2). `verified:3` on the test gate alone, then
`in-progress:4`.
Phase 4 built: `with` in the grammar; set and pass for a leaf and a group; a literal is a
constant, any other value a `$with…` function; the read rule over resolve results; kind
arguments (`using` slot, literal, or the new `computed` entry, which `$init` writes into a
`given[]` word, so the host table's encoding does not change). INT-15's `with` renamed; DIAG-08
gains 14 `with` rows. Gate: vitest `modules: with` 21/21, then `npm run check` green (445 TS +
1560 scenarios ×2), then the differential regenerated and green (12 + 55 + 1). `verified:4` on
the test gate alone, then `in-progress:5`.
Phase 5 built: cross-file definition and references (`core.cjs` `resolverOver`,
`definitionTarget`, `namedAt`, `referencesAcross`; the two providers in `extension.js`); one
spelling for a file's uri; links for a file of functions; highlight, hover and completion for
the new words; handbook §02/§03/§09/§10, README, `CLAUDE.md` §10. Gate: `test/editor.test.ts`
25/25, then `npm run check` green (451 TS + 1560 scenarios ×2). The bundle was driven once
against a `vscode` stub: both providers cross files; a deep file gives nothing, as `HEAD`'s
bundle does (D20). `verified:5` on the test gate alone. The verification stage follows.
**Verification stage, 2026-12-01 (T7):** the §1→§7 walk, rows first. `modules.feature` MOD-01..56
(56 scenarios, 112 fixture files under `e2e/files/mod/`), MOD-60..72 `n/a` naming vitest,
EDT-18..23, HARN-21 (four `@must-fail` for the whole-key-first rule), GAP-07..09, owner questions
10..19, defect D20. No new sentence. Negative controls: 172 one-line mutants (358 scenarios),
every one red on an assertion; the 8 equality checks controlled by a changed input. The matrix
walk added MOD-54, MOD-55 and rows in MOD-17, 30, 47; reading the catalogue back added MOD-56.
Final gate on the final tree: 455 TS + 1726 scenarios ×2 backends + 519 rows (405 covered) + 37
expected failures + 55 runtime + 12 differential + 1 doctest; differential regenerated; no
`runtime/src` change. **`implemented` (T7). T8, then T9, wait on the owner: five questions in
`D`.** No commit ordered.
**One call to overrule at review:** a kind argument bound to a computed `with` value. The agent's
reviewer first read it as an open fork (T10). `$args`'s value is settled by the handbook ("the
value bound at init") and `nested-inputs`, so the build went on; the manifest shape and the host
table's `0x02` reach are CASES owner questions 14 and 15, reported to the owner in the thread.
| [retire-runtime](retire-runtime.md) | `implemented` | 13 | 10 of 10 | nested-inputs (met: `7ae59ae`); wasm-backend (rewrites its §10 text) | ph1–3 `P` (new `src/verify.ts`; id added to §10 at ph9) `T`, ph1 also `package.json`; ph4 `W` `T` `A` (new step + scenarios); ph5 `P` `W` `F` (`src/evaluate.ts`, `src/index.ts`) `T`; ph6 `F` `A` `T`; ph7 `A` `T`; ph8 deletes `R` `V` `E` `D` + `package.json` `.gitignore` + comments in `F` `C` `W` `T` `A`; ph9 `CLAUDE.md` §10 + `wasm-backend.md` `fold.md` `modules.md` `nested-inputs.md` `instance-memory.md` + their board write-sets + memory; ph10 `docs/**` + `README.md` | ph1: in `branch()` of `test/verify.test.ts`, the scan meets `Push 2` at index 4 right after `Jump 5` — where does the height it continues with come from, and what would one running total carry into index 5? · ph2: block 0's condition calls a helper that reads the snapshot slot of block 1 — which functions does the order check read for block 0, and which line of `checkBlocks` refuses? · ph3: in `dynamic { a, b }`, `y = a + b` states `reads: [1]` and leaves out slot 0 (`a`) — in a run of `draw` where only `a` changes, which frame shows the stale `y`, and which rule of the verifier now refuses it? · ph4: a program has `dynamic { a0 … a1000 }` — which function of the module takes those 1,001 values as parameters, which diagnostic does `toWasm` give, and what does `init` of `src/evaluate.ts` give for the same bytecode? · ph5: a host calls `init` on a program whose function 0 ends `Push 1; Jump 0; Ret` — what did the call give before this phase, what does it give now, and which line of `src/evaluate.ts` decides? · ph6: after this phase, which public call can still meet a flat record that is too short, and what does `draw` give when the host leaves one dynamic value out? · ph7: the map drops `rejects_a_stack_overflow` — which error did Rust give for 33 live values, and which scenario of the suite would the same limit refuse today? · ph8: after this phase, a new instruction is added to `Op` in `src/compile.ts` and to no other file — which command of `npm run check` fails first, and on which line? · ph9: a new instruction `Floor` arrives — name the four surfaces it touches, and the check of `npm run check` that tells you first when `src/verify.ts` misses it. · ph10: a reader asks why a `.wasm` file from an unknown source is not safe to run, although the repository has a verifier — name the section of the handbook that answers, and the one sentence of it that does. |
| [publish-package](publish-package.md) | `implemented` | 14 | 4 of 4 | retire-runtime (`implemented`; it wrote `package.json`) | `package.json` (name, paths, `files`, `build`, `prepublishOnly`, license, description) · `test/package.test.ts` (new) · `LICENSE` (new) · `README.md` · `vitest.config.ts` (one comment) · `guide/{installation,troubleshooting}.md` + `guide/**` ships (Q4 b) · `src/**` comments reworded (Q7 b) · `F` `src/evaluate.ts` + `guide/examples/engines.mjs` (Q6 a) · ph4 `CLAUDE.md` §10 (test table). Closes D21; closes D22; D23 stays open (non-goal) | ph1: `compileSource` builds the worker's URL with `new URL('./parse-worker.mjs', import.meta.url)` — beside which file does that land in the built package, and which line of `scripts.build` puts the file there? · ph2: npm adds three files to the tarball with no `files` entry — name them; and which packed file does the `.gitignore` line `out/` remove? · ph3: which single line, added to `src/index.ts`, turns `the export names are the pinned list` red — and which assertion of the test catches it? · ph4: you run `npm publish` — name the three commands `prepublishOnly` runs, in order, and the one thing that stops the publish |
| [math-stackify](math-stackify.md) | `implemented` | 15 | 1 of 1 | — | `W` (`src/wasm.ts`: new `stackify`, the `encodeMath` call + its comment) `T` (`test/wasm.test.ts` `wasm: stackify`; `test/fixtures/example-module-digests.json` re-recorded, 5 of 6 change; the comments at `test/compile.test.ts:533`, `:624`; `test/proofs/math-exhaustive.mts` sample mode + its result file replaced) `A` (`e2e/CASES.md` MATH-04 amended, MATH-10 new, MATH-08 states the sample) · `CLAUDE.md` §10 Numbers. `src/math.ts` does not change | ph1: a list writes `t` from an expression that reads `v`, then writes `v` a second time, then reads `t` once — which condition keeps `t` in a local, and what does the module return for `t` if the pass moves it anyway? |

`math-stackify`: **Executive order 2026-12-06 (R8):** "build math-stackify.md. Do EVERY phase in
one continuous run. Then do the VERIFICATION STAGE." T3+T4 compressed, standing deferral over
the one phase, then the verification stage. Pre-flight: OQ = ∅ passes (OQ1 answered and folded
2026-12-06, option (c), the sample). No live collision: the only colliding plans
(`publish-package`, `instance-memory`) are `proposed`, and no plan is mid-phase. Baseline
`npm run check` green on Node 22.18.0 (mise shim) before any edit: 512 TS + 1734 scenarios ×2
backends + 539 rows (412 covered) + 43 expected failures + 16 vocabulary. Measured before the
rewrite: `mathModule` of sinf 12,190, cosf 12,190, expf 1,472, powf 5,114, modf 1,512 bytes.
`proposed → in-progress:1`. No commit ordered. `src/math.ts` does not change.
Phase 1 built: `stackify` in `src/wasm.ts` (the six-condition rule, the pre-order place scan
for condition 4, the forward walk with a pending-expression map and per-arm write scopes, the
dead-local deletion and renumbering), `encodeMath` calls it first and its comment states the
rule; `wasm: stackify` in `test/wasm.test.ts` (10 tests: the move, one hand-built list per
condition, 20,000 seeded patterns per function, the size ceilings); the digests re-recorded
(`delta.moveby` identical, the other five changed) with a math-stackify line in both digest
tests' comments; `math-exhaustive.mts` sample mode (stride argument, specials always) with the
Node requirement in its header; CASES MATH-04 reworded, MATH-08 the sample, MATH-10 new;
`CLAUDE.md` §10 Numbers amended. Measured: mathModule sinf/cosf 12,190 → 6,135, expf
1,472 → 1,204, powf 5,114 → 2,668, modf 1,512 → 1,512. Negative controls: the old digests
red (2 tests); conditions 2 to 6 removed in turn, each matching test red (condition 6 by
three mutants), condition 3 also red on the real lists' bits; wrong values in the locals
check, the bits oracle and the size ceiling, each red; the proof driver's comparison
sabotaged, differences reported with the offending patterns, then clean. Gate:
`npx vitest run test/wasm.test.ts -t "wasm: stackify"` 10/10, then `npm run check` green on
Node 22.18.0 (522 TS + 1734 scenarios ×2 + 540 rows (412 covered) + 43 expected failures +
16 vocabulary). `verified:1` on the test gate alone (deferral), the question booked in `D`.
One test-design finding, folded in: the first condition-5 list was also refused by condition
6, so the arm now leaves a value that does not read the written local. The sample run
follows, with `src/wasm.ts` final, on Node 22.23.5 (the 2026-12-01 full run's node: the
driver's workers cannot resolve TypeScript on 22.18.0 — D24, filed). The verification stage
follows.
The sample ran on the final `src/wasm.ts` (the first launch was killed by a 10-minute shell
timeout one slice short, and restarted whole): every special pattern and every 64th of the
rest, 100,139,008 inputs per function, **0 differences**, 0.16 h — the result file replaced,
and nothing in `src/wasm.ts` or `src/math.ts` changed after it.
**Verification stage, 2026-12-06 (T7):** the METHODOLOGY §1→§7 walk, rows first. MATH-04
reworded ("the same operations on the same operands"), MATH-08 the sample with its measured
coverage, MATH-10 new (`n/a`, naming `wasm: stackify`); no new scenario — all three rows are
`n/a`, the vocabulary holds at 16; the §3 matrix walk per surface (`W`, `T`, `A`, §10) found
no missing case; the traceability table maps each plan Requirement to its rows; no new gap;
defect D24 filed (the proof driver's Node requirement, no scenario can reach it); owner
question 17 (four stale doc lines outside the write-set: `README.md`, `docs/07`, `docs/06`,
`docs/04`'s `Pow` row); negative controls as above, recorded in the derivation note.
`implemented` (T7). **T8, then T9, wait on the owner: one question in `D`.** No commit
ordered.

`retire-runtime`: **Executive order 2026-12-01 (R8):** T3+T4 compressed, standing deferral over
every phase, then the verification stage. Pre-flight: OQ = ∅ passes; no live collision (no other
plan is mid-phase; `instance-memory` is `proposed`). Baseline `npm run check` green on Node 22.23
before any edit, 21.6 s wall: 460 TS + 1726 scenarios ×2 + 519 rows (405 covered) + 37 expected
failures + 55 runtime + 12 differential + 1 doctest; `npx tsc --noEmit` clean. Citations
re-checked at `0e08146` (the RFC was written at `7ae59ae`; `modules` landed between): two moved
lines fixed; the `computed` kind argument (new in `0834744`) gets three rules under OQ7 (a) with
existing codes (`output_out_of_range`, `output_arity`, `bad_slot`), written into the RFC before
the build. `proposed → in-progress:1`. No commit ordered.
Phase 1 built: `src/verify.ts` (`unknown_op`, `bad_operand`, Proof A; a `Record` over `Op` names and a `never` arm in each `switch`), `test/corpus.ts` (each example and each `Given the program:` text from a Cucumber dry run, with the `e2e/files/` resolver: 1,600 texts, 710 compile, 77 many-file), `test/verify.test.ts`; `tsc --noEmit` joins `check`. Negative control: `target < pc` → the backward-jump test alone red → reverted. Gate: vitest `verify: proof A` 16/16, then `npm run check` green (476 TS + 1726 ×2 + 519 rows + 37 + cargo). `verified:1` on the test gate alone (deferral), then `in-progress:2`.
Phase 2 built: `no_functions`, Proof B (call graph, cycle by an explicit-stack walk), the output table and the block table (bounds, slots, order through the call edges), `VERIFY_CODES` as the one list of codes. Negative control: `bj > bi` → the block-order test alone red → reverted. Gate: vitest `verify: tables` 8/8 (a 100,000-function chain included), then `npm run check` green (484 TS + 1726 ×2 + 519 rows + 37 + cargo). `verified:2` on the test gate alone, then `in-progress:3`.
Phase 3 built: the field rules (`read_set_mismatch` by the verifier's own read-set walk, `bad_slot` for block slots, the record width, `using` and `computed` arguments, `bad_kind_id` on the default sort, `bad_input_path` over both input lists as one namespace) and the `computed` rules of the RFC (`output_out_of_range`, `output_arity`, `bad_slot`). Negative control: the computed check made blind to dynamic slots → its test alone red → reverted. Gate: vitest `verify: fields` 9/9, then `npm run check` green (493 TS + 1726 ×2 + 519 rows + 37 + cargo). `verified:3` on the test gate alone, then `in-progress:4`.
Phase 4 built: `moduleLimits` in `toWasm` (`too_many_params`, `too_many_locals` before any encoding; `body_too_long` per body before the sections), `MAX_PARAMS`/`MAX_LOCALS`/`MAX_BODY_BYTES`; one new sentence `Then the module is refused with code {string}` (vocabulary 15); `wasm-limits.feature` WASM-12..14 with a drawing twin at 1,000 each; WASM-15/16 `n/a` naming vitest. Findings: the fold inlines a `let` called with constants only, so WASM-14 passes a dynamic argument; a frame of 49,996 (50,000 locals) builds and loads, 50,001 gives the engine's `local count too large` (probed with the limit raised); `toWasm` takes ~3 min on 49,999 leaves, so that twin is the frame boundary. Negative controls: `MAX_LOCALS` + 1 → two tests red; a wrong code and a wrong value in the feature → both red; the refusal step on a buildable program → red. Gate: vitest `toWasm limits` 8/8, then `npm run check` green (501 TS + 1732 ×2 + 524 rows + 37 + cargo). D19 repaired. `verified:4` on the test gate alone, then `in-progress:5`.
Phase 5 built: `verify` first in `toWasm` (diagnostic `{ kind: 'verify', code }`), `init` and `evaluate` (`VerifyError` with `code`, no `name` field; `requireVerified`); the branch-shape throws of `translateFunc` become `bad_branch_shape` (internal `BranchShape`, caught in `toWasm`); `WasmDiagnostic` a union; `verify`, `VerifyError`, `VERIFY_CODES` exported. Tests changed as the RFC said: `test/wasm.test.ts` backward → `backward_jump`, bare → `unreachable`, cycle → `call_graph_cycle`, `chain` with an arity-0 root that reads its input; the `step` helper states its true reads. Mutation sweep: 150 per example in the gate; 18,000 offline (12,936 refused, 5,064 ran, 0 faults). Negative controls: `bad_state_index` blinded → 3 guard tests red; `toWasm` without `verify` → the sweep red with untyped throws; both reverted. CASES WASM-04 updated. `npm test` 5.96 s → 6.05 s. Gate: vitest `verify: guards` 6/6, then `npm run check` green (507 TS + 1732 ×2 + 524 rows + 37 + cargo). `verified:5` on the test gate alone, then `in-progress:6`.
Phase 6 built: `EvaluateError` carries `code = 'input_too_short'` with `length` and `width` (the message unchanged), exported from `src/index.ts`; the `never` arm of `runLeaf` throws a plain `Error` (unreachable after the verifier). One new sentence, `Then evaluate on a record of {int} number(s) fails with code {string}`, which evaluates the full width first as its own control (vocabulary 16). IN-22 (`inputs.feature`), NA-04 reworded. Negative controls: a wrong code, and a length that is the full width → both red, reverted. Gate: vitest `input_too_short` 2/2, then `npm run check` green (509 TS + 1733 ×2 + 525 rows + 37 + cargo). `verified:6` on the test gate alone, then `in-progress:7`.
Phase 7 built: `## Test map` in the RFC, 55 rows (gate command gives 55). Facts with no home got one: BR-06 (blend and branch, `branches.feature`, negative control red then reverted); vitest: each operation's operand count (Mod among them), the verifier's read-set through calls and both arms and a constant leaf, a field slot out of range, two jumps that disagree at the second write, the call errors' codes apart from the verifier's. Dropped with reasons: bounds (3 tests), `stack_overflow`, the six size codes, `too_many_blocks`, the bit-set word. Gate: `npm run check` green (511 TS + 1734 ×2 + 526 rows + 37 + cargo). `verified:7` on the test gate alone, then `in-progress:8`.
Phase 8 built: `runtime/` and `scripts/differential.mjs` deleted (`git rm`); `test:runtime` and `build:wasm` gone, `check` ends at `test:expected-failures`; `.gitignore` loses the crate, differential and `wasm-pack` lines. Comments rewritten in `src/` (evaluate, compile, fold, verify, the grammar header; `langium:generate` gives no change), `test/`, `e2e/` (three feature comments, METHODOLOGY, CASES.md: live rows DELTA-29, OP-09, INT-26, INT-45, NA-06..08 say retired or closed, history notes name "the retired crate"). Board: the three OQ5 questions closed, D1 closed. Both gate greps empty but `test/compile.test.ts:1361` (Rust as the source of pinned bits, allowed). Gate: `npm run check` green, no cargo (511 TS + 1734 ×2 + 526 rows + 37), 20.8 s wall against 21.6 s before phase 1 (the gate gained `tsc` and the verifier tests, and lost cargo). `verified:8` on the test gate alone, then `in-progress:9`.
Phase 9 built: `CLAUDE.md` §10 (commitments 1, 2, 3, 5, 6, 7, 8; surfaces `R` `V` `E` `D` out, `P` in, a new instruction touches `C` `P` `F` `W`; test commands; review procedure; craft rules for the verifier; the two Rust Numbers lines out); `fold.md` ("What the verifier demands", re-cited at `src/verify.ts`, the per-phase differential step gone); `modules.md`, `nested-inputs.md`, `instance-memory.md` (status section added; the Rust phase and OQ3 out, phases 0 of 2); `wasm-backend.md` non-goals; board write-sets of `modules` and `instance-memory`; memory leaves `project_standalone_wasm_math`, `feedback_commit_by_feature`. The phase-9 grep gives no line. Gate: `npm run check` green (511 TS + 1734 ×2 + 526 rows + 37). `verified:9` on the test gate alone, then `in-progress:10`.
Phase 10 built: handbook Part 5 rewritten for `src/verify.ts` (the 27 codes, the tables and fields, §07 what it does not check); Part 6 §01–07 replaced (one module, the memory, `$init`, `$fill`, the module rules, the host table, the errors of a frame), §08–10 kept and corrected; Parts 1, 2, 3, 4 (whole: `Op` in TS, the `never` obligations, §09 no verifier limits), 7 (rewritten), 8 (the `Floor` recipe through `tsc`; its step 2 transcript is real, 2026-12-01), 9, `docs/README.md`, `README.md`. Also `guide/troubleshooting.md` and `guide/running.md` (the new codes; not in the RFC list). Two side findings fixed: removing `.gitignore`'s `dist/` un-ignored `editors/vscode/dist/` — re-ignored by path; a `git stash` used to time a test let editor tooling build a `runtime/target/` — deleted. The math ULP test (4.2 s alone at HEAD and now, 5 s default) timed out once under the heavier gate — given `30_000` with the measured reason. Gate: `npm run check` green twice (511 TS + 1734 ×2 + 526 rows + 37, 22.7 s); the phase-10 grep gives no line. `verified:10` on the test gate alone; the verification stage follows.
**Verification stage, 2026-12-01 (T7):** the METHODOLOGY §1→§7 walk, rows first. New rows: VER-01..11 (a section "The verifier and the retired crate": the verifier is reached by hand-built bytecode only, so VER-01..08 and VER-10 are `n/a` naming `test/verify.test.ts` or the test map; VER-09 and VER-11 are gaps P3), WASM-12..16 (ph4), IN-22 (ph6), BR-06 (ph7), HARN-22/23 (six `@must-fail` for the two new sentences, with the fixture `e2e/files/harn/wide.moveby`); WASM-04, NA-04, NA-06..08, DELTA-29, OP-09, INT-26, INT-45 reworded; owner question 20 (the `computed` rules and `bad_input_path`). One vitest test added by the walk: the order of the refusals (verifier, then limits, then branch shape). VER-11 found by measurement: the first `draw` of a module of 30,000 leaves takes 33.5 s (engine compile of `$fill`); not caused by this plan, no source states a time. No defect filed. Final gate on the final tree: `npm run check` green, 21.5 s (512 TS + 1734 scenarios ×2 + 539 rows (412 covered) + 43 expected failures); `cases:check` and `test:expected-failures` green; every phase grep empty but the one allowed hit. `verify`: 1.45 ms on the largest program, 1.1 µs on `Push 1; Ret`. **`implemented` (T7). T8, then T9, wait on the owner: ten questions in `D`.** No commit ordered.

`instance-memory`: written 2026-11-30 from the owner's request ("the outcome looks worth it"),
design page https://claude.ai/artifact/YUynYkmHe86hWM8vaNVBCC. One kept record `rec` = state
(also last frame's) ++ statics ++ snapshots (also `S`); no `last`, no statics compare, f32
`stored`, scratch made once (the crate phase, `Snapshots.on` as a bit set, removed by
`retire-runtime` ph9). No observable change: records
and `stats()` bit for bit against a reference copy of today's `draw`. OQ1–2 open: skip an
unchanged condition (changes `calls`) · f32 state compare (changes `skips`). OQ3 (the 256-slot
gap of the crate) removed by `retire-runtime` ph9. Priority 9 is the agent's proposal. Collides with: `fold` on `T` (in progress,
start after its boundary, R7) · `wasm-backend` on `F` `T` (its ph9 follows this layout; OQ8 answered 2026-12-01: private `last[0…n)`) ·
`vscode-lsp` ph2 on `F` `T`.

`vscode-extension`: written 2026-11-30 from the owner's request ("generate VS code extension +
syntax highlighting for `moveby` file + how to install"). OQ = ∅ — the fork (TextMate grammar vs
Langium LSP extension) is closed in the plan, the rejected option's cost named. **Executive order
2026-11-30 (R8):** T3+T4 compressed, standing deferral over the one phase; the comprehension
question is posed in the reply and booked into `D`. Phase 1 built 2026-11-30: `editors/vscode/`
(manifest `intaniger.moveby-lang` 0.1.0, language configuration, TextMate grammar
`source.moveby`, README with three install paths), the sync test `test/editor.test.ts` (keyword
literals extracted from the grammar file; builtins, constants, curves and operators asserted by
executing the rule regexes), surface `S` in §10, `*.vsix` ignored. Gate: `npx vitest run
test/editor.test.ts` 7/7 + `tsc` clean — after two assertion fixes, a T5' self-loop, the grammar
untouched — then one negative control (`delta` dropped from the keyword rule → the sync test
alone red → reverted), then `npm run check` green (213 TS + 1501 scenarios + 333 rows + 33
expected failures + cargo + 1 doctest). `verified:1` on the test gate alone (deferral), then
`implemented` (T7). **T8, then T9, wait on the owner: one question in `D`.** Committed on the
owner's order 2026-11-30 and pushed to `origin/main` (departs from R6 on that order, as before).
Collides with nothing live: this plan wrote new files and doc lines only; `fold`
(`in-progress:1`) touches none of them.

`vscode-lsp`: written 2026-11-30 from the owner's pick ("Go for B") of the A/B/C menu in the
thread. **Executive order 2026-11-30 (R8):** T3+T4 compressed, standing deferral over every
phase; questions booked into `D`. Pre-flight: `fold` is `in-progress:1` and was writing
`src/compile.ts` (mtime 22:35) — ph1 (`S` `T` only) is collision-free and ran in this tree;
ph2/ph3 wait on fold's boundary. Phase 1 built 2026-11-30: `editors/vscode/core.cjs` (the
scanner + the hover/completion tables), `extension.js` (symbol, hover, completion providers),
`core.d.cts`, manifest `main`, README features. Two T5' self-loops: single-line bodies lost the
comma tail (`x = 40 t, y = 0` → `['x']`) and one destructure bound the full match instead of
the groups. Gate: vitest editor 13/13 + `tsc` clean; one negative control (`mix` arity 3→2 →
the table-sync test alone red → reverted). Full `npm run check` red only in fold's files (3
failures in `test/compile.test.ts`, its WIP) — per the plan's collision rule the check re-runs
at fold's boundary. `verified:1` on the named gate. Committed on the owner's order 2026-11-30
(not pushed). One question in `D`.
**Second executive order 2026-11-30 (R8): "Do EVERY phase in one continuous run. Then do the
VERIFICATION STAGE."** Pre-flight re-run: OQ = ∅; `fold` reached its boundary (`implemented`,
committed `4580865`) and `git status` showed `src/compile.ts` and `test/compile.test.ts`
clean, so the ph2 collision rule was met and the build ran in this tree; baseline `npm run
check` green first (268 TS + 1503 scenarios + 377 rows + 33 expected failures + 55 runtime +
12 differential + 1 doctest). Standing deferral held; `npm run check` at every boundary; each
comprehension question booked into `D`. No design flaw — no T10. No commit ordered.
Phase 2 built 2026-11-30: `Range`/`LinkKind`/`Link` on `CompileResult.links`, both sides;
the spans table over every declaration; links recorded beside every `targets.set` (reads,
dotted halves, calls, builtins, the curve, the `delta` operand); `EmitUnit.decl` and a
per-scope `binds` map for local targets; all four return sites carry links (`src/index.ts`
re-exports through `export *`). Gate: vitest `links` (12 tests) then full check green
(274 TS). Three findings written into the tests: a bare state field resolves through the
walk's *input* branch, so its kind is `input`; the curve's ID is the rule's `curve=`
assignment, not its last leaf; and a fault in one unit does not stop the others, so their
links survive. One negative control (a one-character span change → red → restored).
`verified:2`, question in `D`, then `in-progress:3`.
Phase 3 built 2026-11-30: `definitionAt`/`referencesAt`/`spanHolds` in `core.cjs` (pure, and
declared in `core.d.cts`); the two providers in `extension.js` over a per-document-version
link cache; the esbuild bundle (`main` → `dist/extension.js`, the worker copied beside it,
`import.meta.url` defined to the CJS equivalent); README build step and description. One
bundle smoke in-session with a `vscode` stub (five providers, both providers' answers, the
deep-stack worker through the shim). Two T5' self-loops: the test clicked one past a
half-open span, and expected `bias` unread — both test faults, code unchanged; the end
position now touches a span, where a caret rests after a typed name. Negative controls: a
wrong definition target, the manifest's `main` back at the unbundled entry — each red, then
restored. Gate: vitest editor 19/19, then full check green (286 TS). `verified:3`, question
in `D`. The verification stage follows.
**Verification stage, 2026-11-30 (T7):** the §1→§7 walk. No language form, so §2.1/§3.12
have no card; no vocabulary sentence can carry an EDT id, so all 17 new rows are `n/a`,
naming their vitest blocks (`CASES.md`, "The editor and the links", EDT-01..17 + derivation
notes). The walk found the two vitest gaps the rows needed (an inherited name through every
table; a parse error's empty links) and closed them. One new limitation recorded, not a
gap: navigation on a WHEN target's name gives nothing — the plan scopes links to the resolve
walk, where writes never appear. Four negative controls (NC1 span digit, NC2 definition
target, NC3 the agreement test run strict — it failed on `interpolate.moveby`'s `let t`
binding and that is how the compiler-only rule for locals was found and stated, NC4 the
manifest's `main`), each red where it had to be, then reverted. Final gate: 288 TS + 1503
scenarios + 394 rows (329 covered, 65 n/a or gap) + 14 vocabulary + 33 expected failures +
12 differential + 55 runtime + 1 doctest. **`implemented` (T7). T8, then T9, wait on the
owner: three questions in `D`.** Committed on the owner's order 2026-11-30 as four commits
(`1bbc972` links map · `c34daeb` providers + bundle · `0de9c6e` EDT rows · `98726b3` docs)
and pushed to `origin/main` (departs from R6 on that order, as before).

`delta`: written 2026-11-30 from the owner's request (`delta <state field>` under `WHEN`). Queue
picks: snapshots as extra inputs · from the rising edge · reset · dependency order · block values
only · state fields only · warning · no save/restore, "snapshot can be read-only". OQ1–4 answered
2026-11-30 (T1), folded (T2): `snapshots()` copy · warning reaches through `let`s and outputs ·
Rust gets `step` · both results carry `warnings`. OQ5 answered (T1), folded (T2): `verify` checks the order. OQ = ∅.

**Executive order 2026-11-30 (R8), `delta`:** T3+T4 compressed, standing deferral over every
phase ("Do EVERY phase in one continuous run. Then do the VERIFICATION STAGE"). `proposed →
in-progress:1` on it. Each phase runs its test gate — never deferrable; each comprehension
question is posed at the boundary and booked into `D` above. No commit was ordered.
Phase 1 built 2026-11-30: `delta` in the grammar (`Primary`, `operand=Primary`), the block
table in file order, the snapshot step in `draw`, the D8/D17 repair, the temporary guard on a
condition that reads a `delta` output. Gate: vitest `delta: one block` 14/14, then
`npm run check` green (167 TS + 1428 scenarios + 282 rows + 29 expected failures + 42
runtime). `verified:1` on the test gate alone (deferral), then `in-progress:2`.
Phase 2 built 2026-11-30: the topological sort over the block dependencies (file order breaks
ties), the temporary guard removed. Gate: vitest `delta: order` 3/3, then `npm run check`
green (169 TS + 1431 scenarios + 285 rows + 29 expected failures + 42 runtime). `verified:2`
on the test gate alone, then `in-progress:3`.
Phase 3 built 2026-11-30: `Program.blocks`, the five `verify` codes (the order check walks
Proof B's call edges), `Snapshots` with fixed arrays and private fields, `Verified::step`,
the frame-sequence mode in `scripts/differential.mjs`, `examples/delta.moveby` (a later block
feeds an earlier one; exact conditions), EX-10. Differential regenerated: 6 tests. Gate:
`cargo test step_` 10/10, then `npm run check` green (169 TS + 1432 scenarios + 286 rows +
29 expected failures + 52 runtime + 6 differential + 1 doctest). `verified:3` on the test
gate alone, then `in-progress:4`.
Phase 4 built 2026-11-30: `warnings` on both compile results (also in `src/index.ts` and the
deep-stack worker), the reach walk with a per-unit memo and an in-progress guard. Gate:
vitest `delta: warning` 6/6, then `npm run check` green (175 TS + 1432 scenarios + 290 rows +
29 expected failures + 52 runtime + 6 differential). `verified:4` on the test gate alone,
then `in-progress:5`.
Phase 5 built 2026-11-30: `instance.reset()` and `instance.snapshots()` (file order, copies,
own keys); `BlockEntry.when` carries the file position. Gate: vitest `delta: host` 6/6, then
`npm run check` green (181 TS + 1432 scenarios + 296 rows + 29 expected failures + 52
runtime + 6 differential). `verified:5` on the test gate alone, then `in-progress:6`.
Phase 6 built 2026-11-30: `delta` in the handbook (§02, the reserved-words list, §05 level
10), the block table in `docs/04`, the five codes and the table check in `docs/05`, the
snapshot step in `docs/06` §09, `CLAUDE.md` §10's one sentence of state, the purity wording
and the memo comment narrowed to programs with no `delta`, README. Gate: vitest `docs` 4/4,
then `npm run check` green (182 TS). `verified:6` on the test gate alone.
**Verification stage, 2026-11-30 (T7):** the §1→§7 walk closed the catalogue — matrix rows
DELTA-26..31, the Requirements traceability table, four negative controls (rising copy
dropped; table left in file order; on-test as `c > 0`; `snapshots()` not a copy — each red,
then reverted), and two test-design findings recorded. Final gate: 182 TS + 1444 scenarios
+ 302 rows + 29 expected failures + 52 runtime + 6 differential + 1 doctest. **`implemented`
(T7). T8, then T9, wait on the owner: six questions in `D`.**
Priority 7 is the agent's proposal. Collides with: `wasm-backend` on `F` `T` (its wrapper owes
the snapshot step) · `leaf-memo` on `C` `F` `T` `A` `E` `D` · `mod-pi-tau` on
`G` `g` `C` `R` `V` `E` `T` `D` `X` `A` (until its T9) — none live: no other plan is mid-phase.
The owner committed this build as `1e4d698` (2026-11-30, 21:45), before the `leaf-memo` build.

`mod-pi-tau`: written 2026-11-30 from the owner's request ("`mod` and `pi` … to OSCILLATE like
beat lang"). Picks: `a % b` infix · Euclidean (`rem_euclid`) · `pi` + `tau` as constants ·
no `oscillate` form · `time` is a plain `state` field (a `delta` keyword under `WHEN` is planned,
separately). OQ1 answered 2026-11-30 (T1), folded (T2): option (a), no declaration site may take `pi`/`tau` — the compiler rejects the name at all eight. OQ = ∅. The build then began in another session: the row above is current, this note's pick list is not a status. One new instruction `Mod`, bit-exact (198,393 pairs measured).
Priority 6 is the agent's proposal. Collides with: `wasm-backend` on `F` `T` `D` (and it owes a
`Mod` lowering: wasm has no float remainder) · `leaf-memo` on `C` `F` `T` `A`.

**Executive order 2026-11-30 (R8), `mod-pi-tau`:** T3+T4 compressed, standing deferral over
every phase. Built in one continuous run: `proposed → in-progress:1 → verified:1 → in-progress:2
→ verified:2 → in-progress:3 → verified:3`, then the `e2e/METHODOLOGY.md` walk, then
`implemented` (T7). Each phase ran its gate — `cargo test mod_`, vitest `operators: remainder`,
vitest `constants`, vitest `docs`, and `npm run check` green at every boundary; each
comprehension question was posed at the boundary and booked into `D` above — three questions,
none answered, so **T9 waits on the owner**. One commit per phase on local `main`, not pushed:
remainder, constants, docs, verification closure. The bit-identity claim re-derived for the
build: 198,393 finite `f32` pairs, `rem_euclid` against the TS arm mirrored in `f64`, 0
mismatches. Final gate: 153 TS + 1403 scenarios + 271 catalogue rows + 42 runtime + 5
differential + 1 doctest, with `cases:check` and `test:expected-failures` green. Four negative
controls run and reverted. **T8, then T9, wait on the owner.**

`fold`: written 2026-11-30 from the owner's order ("Disregards **architectural commitment 7**. I
want constant folding optimization and similar optimization approaches that a good compiler would
normally do as well"). **OQ1–3 answered 2026-11-30 (T1), folded (T2). OQ = ∅. Awaiting T3:** (a)
the exact set, five phases · (b) arithmetic only — `sin cos sqrt exp ^` stay instructions, so
`2 ^ 10` stays `Push 2, Push 10, Pow` and a constant spring `interpolate` keeps its `Call` · (a)
the rule is "exact optimization only" (the new commitment-7 text is in `fold.md`, Decision).
Shape: one new stage 5b, `src/fold.ts`, between emit and link; a
constant is computed with the arithmetic of `src/evaluate.ts`, in `f32`, instruction by
instruction; nothing is reassociated; no instruction changes; `runtime/src` untouched; the
differential is regenerated in every phase and its sample values must not move. Measured before
the plan: `4 + 3` is 4 instructions; the six examples are 382 instructions; the five identities
are exact on 1,000,020 `f32` values, `x + 0` fails at `-0` (`fold.md`, Context). Priority 6 is
the agent's proposal. **Collides live with `leaf-memo`** on `C` `T` `A` `D` + `CLAUDE.md` §10 +
`docs/04-bytecode.md`: `leaf-memo` is `in-progress:3` in this tree with uncommitted edits in
`src/compile.ts`, `test/compile.test.ts`, `e2e/` and the docs. `fold` waits on `leaf-memo`
reaching a boundary, or on a worktree — **cleared the same evening**: `leaf-memo` reached
`implemented` and was committed (`b594a19`). `leaf-memo` landed first on purpose: `fold` ph3
regenerates the differential that `leaf-memo` ph3 extends, and the fold makes read-sets smaller.
Decision page published in the thread on 2026-11-30; the plan file is the source of truth.

**Executive order 2026-11-30 (R8), `fold`:** T3+T4 compressed, standing deferral over every phase,
then the verification stage. Pre-flight at 22:28: OQ = ∅ passes. No live collision: `leaf-memo` is
`implemented` and committed (`b594a19`), `vscode-extension` is `implemented`, and nobody writes
(newest source mtime 22:27:42, `CLAUDE.md`, a one-line `S` row). Baseline `npm run check` green on
Node 22.18.0 before any edit (213 TS + 1468 scenarios + 333 rows + 33 expected failures + 55
runtime + 12 differential + 1 doctest). `proposed → in-progress:1` (T3+T4 compressed). Standing
deferral over every phase; `npm run check` at every boundary; each comprehension question is
booked into `D`. No commit ordered.
Phase 1 built 2026-11-30: `src/fold.ts` (the analysis, the synthesis, rules 1, 2, 3, 7 and 8, a
table of 19 operations; a `Call` is copied), stage 5b in `compile`, `compile(ast, { fold })`,
`export type Nullary`; the header and the `commitment 7` comment in `src/compile.ts`; commitment 7
and surface `C` in `CLAUDE.md`; five emit-shape tests re-pinned on the unfolded build;
`fold: constants` (12 tests); `fold.feature` rows `FOLD-01`–`06`. Gate: vitest `fold: constants`
12/12, then the differential regenerated and green (12 + 55 + 1), then `npm run check` green
(225 TS + 1474 scenarios + 339 rows + 33 expected failures). The differential's own grid, from
both compilers: 5,213 cells, 0 mismatches. `verified:1` on the test gate alone (deferral), then
`in-progress:2`. Three findings of the build, each written into the RFC: the differential file is
git-ignored (`.gitignore:12`), so no committed value exists to compare against, and the grid is
read from both compilers instead; `examples/delta.moveby` has no constant subexpression, so "each
example is shorter" became "no example is longer"; in phase 1 only `interpolate` (205 → 203) and
`oscillate` (50 → 48) shrink.
Phase 2 built 2026-11-30: rules 4, 5 and 6. The analysis is condition-sensitive — a
`JumpIfFalse` on a known value propagates only the path that runs, so a dead arm is unreachable
and the synthesis does not emit it (Proof A rejects unreachable code); a join with one path keeps
its pending constant; `compact` also drops a jump that lands on itself. One emit-shape test
(`each let gets its own slot`) re-pinned on the unfolded build; `fold: bindings` (11 tests);
rows `FOLD-07`–`10`. Gate: vitest `fold:` 23/23, the differential regenerated and green, the
grid from both compilers 5,213 cells 0 mismatches (`interpolate` 205 → 131), `npm run check`
green (242 TS + 1478 scenarios + 343 rows + 33 expected failures). `verified:2` on the test gate
alone (deferral), then `in-progress:3`. One slip in the RFC corrected: `(2 + 3) * (if 1 > 0
then 1 else x)` is `Push 5`, not `Push 6`.
Phase 3 built 2026-11-30: rule 9. A `Call` with only known arguments runs its callee through the
analysis, on the code as emit wrote it; one result per callee and per argument values (a diamond
of 24 levels compiles in 5 ms). A constant leaf folds into each reader. The build found one defect
in the agent's own analysis and repaired it before any gate: `result` started as `UNKNOWN`, the
same value as "no `Ret` reached yet", so `meet` returned unknown for every function and no call
folded (a smoke run, not a test, found it; the phase tests pin it now). Five emit-shape tests
re-pinned on the unfolded build (`a field is read by its name`, `one object reads another
object's property`, `a direct call passes arguments through the frame`, the two `fpDelta` tests);
`fold: calls` (12 tests); rows `FOLD-11`–`14`. Gate: vitest `fold:` 35/35, the differential
regenerated and green, the grid 5,213 cells 0 mismatches, `npm run check` green (254 TS + 1482
scenarios + 347 rows + 33 expected failures). `verified:3` on the test gate alone (deferral),
then `in-progress:4`. Row numbers moved by one against the RFC: the constant spring is two rows
(`FOLD-11` by the INT-25 oracle, `FOLD-12` exactly `d` past `b`), so the identities are
`FOLD-15`–`17`.
Phase 4 built 2026-11-30: the five identities. `x * 1`, `x / 1` and `x - 0` apply where the
constant is the pending right operand; `1 * x` by a one-instruction look-ahead at the pending 1
(a compound right operand such as `1 * (x + y)` or `1 * -x` keeps its Mul, stated in the tests);
`-(-x)` by a peephole on the last emitted instruction. `x + 0`, `0 + x`, `0 - x`, `x * 0` and
`x ^ 1` stay, each pinned at `-0`, `0`, `Infinity`. The Rust measurement of the board: rustc
1.94.1, 1,000,016 `f32` values, 0 mismatches for the five, 1 for `x + 0` at `-0`. `fold:
identities` (6 tests); rows `FOLD-15`–`17`. Gate: vitest `fold:` 41/41, the differential
regenerated and green, the grid 5,213 cells 0 mismatches, `npm run check` green (260 TS + 1485
scenarios + 350 rows + 33 expected failures). `verified:4` on the test gate alone (deferral),
then `in-progress:5`.
Phase 5, the build, 2026-11-30: a function that no output and no block condition reaches leaves
the layout (`foldStage` takes the roots; the `Call` placeholders are numbered again on copies).
Four layout tests re-pinned, three on the unfolded build (`each output compiles to its own leaf
function`, `a let named tree_1_z does not collide`, `jump targets are rebased`), and the phase-3
assertion that kept `f` in the table. `fold: dead functions` (7 tests). Gate: vitest 254/254 for
the file, the differential regenerated and green, the grid 5,213 cells 0 mismatches, `npm run
check` green (267 TS + 1485 scenarios + 350 rows + 33 expected failures). `verified:5` on the
test gate alone (deferral). The verification stage follows before `implemented`.
Phase 5, the handbook, 2026-11-30: `docs/03-compiler.md` (stage 5b in Fig 1 and the table, the
callout "Stage 5b folds, exactly", a new §07 with the two tables and how to read folded code, the
sections after it renumbered), `docs/09-roadmap.md` (the row on reassociation), `README.md` (three
stage lists), the `src/index.ts` header, and the commitment-7 lines of `leaf-memo.md` and
`wasm-backend.md`.
**Verification stage, 2026-11-30 (T7):** the `e2e/METHODOLOGY.md` §1→§7 walk. The fold adds no
language form, so §2.1, §3.3 and §3.12 have no row. The §3 matrix closed the catalogue:
`FOLD-18`–`35` (overflow, underflow with each sign, the truth edge of a folded condition, a
`WHEN` that never holds with a `delta` block, a static input, purity, stage order twice, reads
before and after a source, a chain, an overridden source, width, `interpolate` at its three
edges), and `FOLD-36`–`43` are `n/a` rows that name the vitest block or the measurement that
owns each. One new gap, **`GAP-06`** (P3): `cases:check` skips a row whose id is not `XX-99`
and reports nothing — eight `FOLD-N` rows were invisible to the count until numbered. Not
repaired: outside the RFC. Twelve negative controls, each red where it had to be and reverted,
the stage file compared equal afterwards: NC1 `Add` without its round (2 red), NC2 the pending
constant after the unknown (2), NC3 the analysis not condition-sensitive (7), NC4 `x + 0` as an
identity (1), NC5 no flush at a join (3), NC6 and NC7 the helpers throw and fail on bad input,
NC8 `FOLD-02` with `16777218` ("value is 16777216, expected 16777218"), NC9 NC5 through the Rust
differential (6 red, `height_mismatch` on three examples), NC10 the look-ahead of `1 * x`
widened to the quotient (1 — and it passed at first, because no test pinned `1 / x` staying:
the case was added), NC11 only the roots kept (4), NC12 a callee run that ignores its frame
(5). Four test-design findings are in the catalogue. No defect in the compiler or the runtime.
Final gate: 268 TS + 1503 scenarios + 377 rows (329 covered by 1536 scenarios, 48 n/a or gap) +
33 expected failures + 55 runtime + 12 differential + 1 doctest. **`implemented` (T7). T8, then
T9, wait on the owner: five questions in `D`.** No commit ordered; the work is uncommitted on
top of `b594a19`.

`leaf-memo`: written 2026-11-30 from the owner's request (per-field dependency analysis, skip a
field whose deps did not change, "same concept to `useMemo`"). OQ1–5 answered 2026-11-30 (T1),
folded (T2): logical split · static read-set · always on · Rust `Verified::reads` (ph3 now
unconditional) · public `Instance.stats()`. OQ6–7 answered 2026-11-30 (T1), folded (T2): three
totals since `init` (`runs`/`skips`/`calls`) · the behaviour suite pins them (one new sentence,
`MEMO-09`..`11`). **OQ = ∅; T3 came with the executive order below.** Priority 5 is the agent's proposal.
Instructions unchanged; differential regen in ph3 only. Collides with: `wasm-backend` on `F`
(`src/evaluate.ts`) `T` `D` · `delta` on `C` `F` `T` `A` `E` `D` — no longer live: `delta` reached
`implemented` first and the owner committed it as `1e4d698` (21:45), so this plan's work sits
on a commit of its own base, uncommitted · `state-to-outputs` + `interpolate` on `C` `T` (until
their T9).
`wasm-backend` ph9 (was ph7, then ph8) waits on this plan's ph1 (`reads`) — met.

**Executive order 2026-11-30 (R8), `leaf-memo`:** T3+T4 compressed, standing deferral over every
phase, then the verification stage. **Stopped at the pre-flight, 21:14.** OQ = ∅ passes. The
`delta` collision fails it: `delta` is `in-progress:3` in this tree and wrote `runtime/src/lib.rs`
at 21:13, uncommitted on every shared surface. The row stays `proposed`; `in-progress:1` waits on
`delta` reaching a boundary, or on a worktree for `leaf-memo`. No code touched.
**Cleared by the owner, 2026-11-30: "`delta` is implemented, go."** Pre-flight re-run: OQ = ∅;
`delta` is `implemented`; nobody writing (newest mtime 21:32:57); baseline `npm run check` green
on Node 22.18.0 before any edit (182 TS + 1444 scenarios + 13 registrations + 29 expected
failures + 52 runtime + 6 differential + 1 doctest). `proposed → in-progress:1` (T3+T4
compressed). Standing deferral over every phase; `npm run check` at every boundary; each
comprehension question is booked into `D`. No commit ordered. `leaf-memo` lands second, so its
ph1 owes `changed` after the snapshot step, and that order's test.
Phase 1 built 2026-11-30: `reads` on every field and property leaf (`readSets` in
`src/compile.ts`, after link); the leaf cache and the counts in `Instance.draw` (`last`, one
stored value per leaf, `Object.is` per slot of the read-set, built after the step);
`draw` and `evaluate` share `runFrame`; public `Instance.stats()` (`LeafStats`, `Stats`);
`memo.feature` rows `MEMO-01`..`10` and the fourteenth sentence `Then {path} has {int} run(s),
{int} skip(s) and {int} call(s)`. Vitest `leaf reads` 7/7, `draw skips unchanged leaves`
10/10, then `npm run check` green (199 TS + 1454 scenarios + 14 registrations + 312 rows + 29
expected failures + 52 runtime + 6 differential + 1 doctest). `verified:1` on the test gate
alone (deferral), then `in-progress:2`. Two plan texts corrected in place: the sentence takes
Cucumber's optional plural, because the plan's own rows say "1 run"; the length check is
before the step, not "as today" (D18 below).
Phase 2 built 2026-11-30: before a frame runs, each unchanged leaf's stored value goes into
the frame's memo, so a reader's `Call` costs one read; `docs/06` §10 (the leaf cache), the
read-set paragraph in `docs/04` §01, and `CLAUDE.md` §10's sentence of state (the instance
holds the leaf values beside the snapshot table); row `MEMO-11`. Vitest `draw reads stored
leaves` 3/3, then `npm run check` green (202 TS + 1455 scenarios + 14 registrations + 313
rows + 29 expected failures + 52 runtime + 6 differential + 1 doctest). `verified:2` on the
test gate alone (deferral), then `in-progress:3`.
Phase 3 built 2026-11-30: `SlotSet` (`[u64; 4]`, `contains`, `is_empty`, `slots`) and
`Verified::reads(output)` in `runtime/src/eval.rs`, an iterative walk on two fixed sets; the
match names every variant, so a new one is a compile error there too; `pub use SlotSet` in
`lib.rs`; `scripts/differential.mjs` emits one `reads_<example>` test per example through one
`rustProgram` builder. Regenerated differential: 0 lines removed, 543 added — the existing
`differential_*` tests are byte-identical, as the plan requires. `langium:generate` left
`src/generated` byte-identical. Rust `reads` 3/3 (`reads_follow_calls_and_both_arms`,
`reads_of_a_constant_leaf_is_empty`, and `reads_reach_the_fourth_word_of_the_set` for the
bitset's fourth word). `npm run build && node scripts/differential.mjs && npm run test:runtime`
green (55 runtime + 12 differential + 1 doctest), then `npm run check` green (202 TS + 1455
scenarios + 14 registrations + 313 rows + 29 expected failures + 55 runtime + 12 differential +
1 doctest). `verified:3` on the test gate alone (deferral). The verification stage follows,
before `implemented` (T7).
**The ph1 question was re-pointed during the verification stage, before any answer:** it first
named `MEMO-07`, whose slot sits on the fall-through path, so a walk that kept only that path
loses nothing there and no frame of it goes stale. It names `MEMO-24` now (the slot in the arm
at the jump target), where the control is red on a value.
**Verification stage, 2026-11-30 (T7):** the §1→§7 walk mapped every Requirement to rows first,
then added `MEMO-12`..`24` (the sign of zero in a stored value, the infinities, inherited names
in `stats()`, the truth edge, fifty leaves, one frame deep, a second `init`, the frame of a
skipped object, a reader before its source, a reader of an override, a `delta` leaf, a
condition's entry in `calls`, the arm at the jump target), `HARN-20` (four `@must-fail`: a wrong
runs, skips and calls, and a path that is not a leaf), vitest NA-12..17 (a sub-`f32` change, an
extra state value, D18's refused frame, `reset()` with the cache), owner question 9, and the
traceability table. Seven negative controls run and reverted, the three source files back at
their pre-control hashes. Two findings changed the catalogue: no scenario can see the order of
the change test and the step, because it matters only after `reset()` and no sentence resets
(vitest holds it); and `MEMO-07` could not go stale on a fall-through-only walk, so `MEMO-24`
was added. Final gate on the final tree: `npm run build && node scripts/differential.mjs &&
npm run test:runtime` green (55 runtime + 12 differential + 1 doctest), then `npm run check`
green (206 TS + 1468 scenarios + 14 registrations + 333 rows + 33 expected failures + 55 runtime
+ 12 differential + 1 doctest). **`implemented` (T7). T8, then T9, wait on the owner: three
questions in `D`, none answered.** This is the boundary `fold` waits on.

`state-to-outputs`: written 2026-11-29 from `.claude/docs/moveby-lang-redesign-20261129.md` §7.
OQ1–6 answered 2026-11-29 (T1), folded (T2): `out field` · `$kind` key, every frame, call name as
string · bare sibling read shadows · `static`/`input` reserved. OQ7–8 answered 2026-11-29 (T1),
folded (T2): `$args` in the result · bare name in `WHEN` = top-level. OQ = ∅. Collides with:
`wasm-backend` on `F` `T` `D`.

**Read before T9 (found by `cucumber-e2e`, 2026-11-30):** `npm run check` was green at `df70fb7`,
but three defects sit in lines this plan added: **D5** (`3e894b6`), **D6** and **D8** (`ac4f7d0`).
See Known defects. D9, D10, D12 were measured identical at `76ebfe1`, so they predate it.
D5 and D6 were repaired 2026-11-30; D8 was repaired 2026-11-30 in `delta` ph1.

**Executive order 2026-11-29 (R8):** the owner compressed T3+T4 into one event and granted a
standing deferral over every phase. The board went `proposed → in-progress:1` on it. Each phase
still ran its test gate (`npm run check`, never deferrable); each phase's comprehension question
was posed at the boundary and is booked into debt `D` above — eight questions, none answered.
The build reached `implemented` on 2026-11-29 (T7). **T9 waits on the owner**: every booked
question must be answered (`D = ∅`) before the plan can be approved. One commit per phase:
`62af752` (fields) · `ac4f7d0` (static input) · `3e894b6` (objects) · reads (cross-object,
see `git log`) · `806af3f` (WHEN) · manifest · kind entry · docs. Final gate green: 119 TS +
39 runtime + 3 differential + 1 doctest.

`wasm-backend` also: its ph4 no longer owes the D2 fix — D2 was repaired 2026-11-30 outside
that plan (see Known defects), and `@bug @D2` is gone from BIF-07
(`e2e/features/builtins.feature`). Its `Pow` import owes the question-8 special case
(±1 to a NaN or infinite power → `1`), noted in the plan.

`wasm-backend`: OQ1–3 answered 2026-10-25 (T1) → NaN in/NaN out · host `Math` imports · delivery
path only. Folded in (T2). **Decision H (2026-11-29): no T3 until it is revised in place to the
`state-to-outputs` layout** (memory for `fill`, an init export, one export per leaf; module values
stay `f32`, the host wrapper adds `$kind` and `$args`). Depends on
`state-to-outputs`. Follow-up owed after it: retire `runtime/` (new plan).
**Revised in place 2026-11-30 (Decision H done), owner order "update the plan":** one fixed
memory (`in[]`, `out[]`), `$init(statics)`, `$fill(state)`, one export per leaf under its output
path; module exports start with `$` so an output named `fill` cannot collide; the `pow` ruling
(D16) lives in the module, not the import. Agent's reading of "init checks the asset set": the
wrapper's `init` throws `InitError`, `$init` only writes — owner may correct. New ph7: the
`leaf-memo` skip inside `$fill`. **OQ1–3 open** (skip in module / wrapper / not here · `out[]` as
the cache or a private `cache[]` · OQ3, added 2026-11-30: does the wasm instance have
`leaf-memo`'s public `stats()`), so no T3 yet. Priority inversion: ph7 (priority 2) waits on
`leaf-memo` ph1 (priority 5) — reported, not reordered. Collides with `mod-pi-tau` (second to
land owes the `Mod` lowering) and `leaf-memo` on `src/evaluate.ts`.
**Reviewed against the tree 2026-11-30 (`f485f33` + `fold` ph3 uncommitted), owner order "update
the RFC":** citations re-pinned · D8 Non-goal dropped (repaired) · ph7 dep met, priority inversion
gone · `mod-pi-tau` landed first, so this plan owes `Mod` (`oscillate.moveby`) → new OQ4 (5th import
/ exact in-module / refuse) · `delta` makes `W = n + k + s` and adds a block step; stateless
`evaluate` is no oracle for it → OQ5 (`$fill` steps / wrapper steps / refuse), OQ6 (`reset()` +
`snapshots()`) · no D11 memo in the module, work grows with call paths, no ceiling (D15) → OQ7 ·
fold makes every ph1 program one `Push` → ph1 arithmetic tests compile `{ fold: false }`, `Push`
written by bits. `emitBranch` shape measured intact at fold ph3. Fold ph5 still owns Constraint 7,
the `binaryen` row and the "Optimise" Non-goal. **OQ1–7 open, no T3.**
**Took the `instance-memory` layout 2026-11-30 (owner order):** ph7 keeps each value once — no
`last[0…W)`, static slots never compared (`$fresh` covers `$init`), snapshot slots of `in[]` are
`delta`'s store with the change bit set on the rising-edge write (OQ5 a: `on[]` flags only).
Exported `$memory` makes the state-slot compare a fork → **OQ8** (compare `in[i]` itself / private
`last[0…n)`, rec. b). Wasm compares post-`f32` bits; TS compares raw host values — same records,
`skips` may differ. No dep on `instance-memory`'s build. **OQ1–8 open, no T3.**
**Standalone module 2026-11-30 (owner, picked option C of a menu):** no imports; the module's
own `sin`/`cos`/`exp`/`pow` are the language's definition, `evaluate` runs the same algorithm
(replaces the 2026-10-25 host-`Math` pick). New ph6 = the algorithm in TS (`src/math.ts`,
`evaluate` arms, §10 Numbers rule, docs, moved pins, differential regen); old ph6→7, ph7→8.
OQ4 (a) (host `Mod` import) closed → (b) in-module `$mod` now recommended. New **OQ9** (algorithm:
musl f32 / fdlibm f64 / CORE-MATH correctly rounded) · **OQ10** (one source list run by `evaluate`
and encoded by `toWasm` / two copies). Rust keeps `f32::sin` + tolerance (non-goal). Ph6 collides
with `fold` on `T` `A` `D` (in progress) · `instance-memory` + `vscode-lsp` ph2 on `F` `T`.
**OQ1–10 open, no T3.**
**Final review 2026-11-30 (owner order):** new "What a host still needs" section (table · wrapper
rules · contract · stack) + host contract into `README.md` in ph7 (Constraint 8 asked, no phase
wrote it). New **OQ11** (host table in a custom section — reopens owner fork I "module carries no
manifest" / two files) · **OQ12** (call-depth bound: measured large bound, rec. / Proof B's 16/64 — would refuse a `@LIM-03`-shaped chain, 21 deep, against D15's direction / none) ·
**OQ13** (= the old Decision-H reading, was held as fact: wrapper `InitError` / `$init` returns
index) · **OQ14** (leaf export: runs on `in[]` / returns `out[k]`) · **OQ15** (math as its own
plan `language-math`, rec. — would move ph6 + OQ9/10 out). **OQ1–15 open, no T3.**
OQ9/OQ10 corrected 2026-11-30 (musl opened): `expf`/`powf` need `u64` (TS emulates) ·
`__rem_pio2_large` has a data-dependent `goto` (no proven bound for the no-loop module) · OQ10 (a)
steps can't drift but each op is still twice · new option (c) one copy in wasm, `evaluate` calls
it. Measured on an illustrative kernel: early round → 0.7% differ, reorder → 0 of 21.5M. (a) now
recommended only weakly.
**OQ3 answered 2026-12-01 (T1), folded (T2): debug build.** `toWasm(bc, { stats: true })` adds
`counts[0…3L)` + increments; release has none and no `stats()`. Cost named: the counted build is
not the shipped build. Lost: always-count, `$init` switch (one file), no stats. Ph8 builds it
(ph7 under OQ1 b/c) + a test that release code = debug code minus increments. 14 OQs open.
**OQ14 answered 2026-12-01 (T1), folded (T2): no export per leaf.** Exports are `$memory`
`$init` `$fill`. Drops part of Decision H ("one export per leaf") and moveby decision 57's
per-function exports (record lives in `interactive-resume`, not edited). OQ1 (b) (wrapper skip)
needed those exports → closed; OQ11 weighs more (module holds no output name). Lost: export reads
last `$fill` · export runs the leaf (skips `delta` step: 5 vs 0). Plan's earlier 42/57 wording
was wrong and is removed. 13 OQs open.
Not yet folded (owner: "discuss first"): wasm as the single source of truth for e2e.
**OQ1, OQ2, OQ4–13, OQ15 answered 2026-12-01 (T1), folded (T2)** — owner's pick list: skip in
module · `out[]` is the cache (rec. was private) · `$mod` exact in module · `$fill` steps delta ·
`reset`+`snapshots` · memo · private `last[0…n)` · musl `f32` · one source list · host table in a
custom section (reopens fork I for the module; noted in the redesign doc §7) · high measured depth
bound · wrapper `InitError` · math stays ph7 here (rec. was own plan). OQ14 had been answered
"no export per leaf" earlier the same day. Plan consolidated: 9 phases (new ph5 delta; builtins
6, math TS 7, math wasm 8, skip + debug stats 9); musl's data-dependent `goto recompute` gets its
bound by exhaustion over finite `f32` inputs in ph7; memo rules copied from `draw` (cleared per
condition and per leaf pass; skipped leaves seeded; own-turn run stores nothing) so debug `stats`
can equal TS. **New OQ16** (host-table format: JSON rec. / binary) · **OQ17** (engines for the
depth bound: browsers + Node rec. / Node only). No T3. Copy before the fold:
scratchpad `wasm-backend.before-fold-20261201.md`.
**OQ16, OQ17 answered 2026-12-01 (T1), folded (T2)**, both against the recommendation: host table
in a **binary** form (LEB128 + UTF-8; layout in Architecture › The host table; round-trip test in
ph1) · depth bound measured on **Node only** (Safari/JSC may trap; host contract says so). Folding
exposed a conflict the earlier fold had hidden (the table listed each block's `at` = `file:line`
while claiming no `file:line`) → **new OQ18**: where wasm `snapshots()` gets `at` (table carries
it, rec. weakly / report `when` instead / optional second input to `loadWasm`). No T3.
**OQ18 answered 2026-12-01 (T1), folded (T2): (b)**, against the weak recommendation — the wasm
`snapshots()` reports the block's file index `when` in place of `at`; no `file:line` in the module
(fork I kept whole). Owner's rule with the pick: "an index must be absolute unchanged index
during frame run" — `when` is fixed before the dependency sort (`src/compile.ts:1113`–`1123`),
`on[i]` follows the table, the report never shows `i`. Pinned by a ph5 test on
`examples/delta.moveby` (table runs the 2nd file block first; `walk` → `0`, `clock` → `1`, alone
and together) + a Requirement. Cost: the two `snapshots()` differ (`1` vs `"delta.moveby:17"`);
no `e2e` step reads `at`.
**OQ18 amended 2026-12-01 (T1), folded (T2)** — owner: "`snapshots()` can be changed to ordinal
index for both `wasm` and `evaluate`. Without `file:line`." So **both paths** report `when`; the
"two reports differ" cost is gone. This is a **behaviour change on `evaluate`** and it lives in
ph5 (where the report helper is extracted; wasm has no `snapshots()` before ph5): `SnapshotEntry`
changes, `test/compile.test.ts:2115` + `:2955`, `DELTA-21`/`DELTA-24` (24 expected one `at` for
two blocks on one line → two indices), `docs/02-language.md:205`–`207`, `delta.md`. `BlockEntry.at`
**stays** on the `Bytecode` (build's side of fork I; Rust/differential read no `at`) — a Non-goal.
Folding it found one fork → **OQ19**: the key's name (`index`, rec. / keep `at` as a number /
`when`). **OQ19 answered 2026-12-01 (T1), folded (T2): (a) `index`** — an entry is
`{ index, values }` on both paths. The owner then asked: "can manifest contain a mapping of block
`file:line` with an index as well?" → **OQ20**: `Manifest` has `state` `static` `outputs[]` with
`at` per output but no `blocks` (`src/compile.ts:199`–`203`); the map exists only as
`Bytecode.blocks[k].{when, at}`. Options: own one-phase plan `manifest.blocks = { index, at }[]`
(rec.; writes `C` `T` `docs/02`; nobody writes `C` now) / in wasm ph5 (adds `C` to its write-set) /
not now. **OQ20 answered 2026-12-01 (T1), folded (T2): (b)** — `Manifest.blocks = { index, at }[]`
in file order, built in **ph5** (type `compile.ts:199`–`203`, builder `:1191`, a test, the
manifest sentence of `docs/02`; ph5's write-set gains `C`, `Manifest` only; fork I′ note added to
the redesign doc). **Citations re-pinned 2026-12-01** against `fdae529` (`fold` `implemented`):
13 `compile.ts` pins moved (`emitBranch` `:1725`, `Ret` `:1952`, stage 5b `:1151`–`1153`,
`stateArity` `:715`/`:1213`/`:1221`, params-first `:1309`–`1312`, …); the `emitBranch` shape
re-measured with `tsx scratchpad/shape.mts`: 0 bad functions over 6 examples + 2 probes;
`evaluate.ts` pins spot-checked (`b594a19` is the file's last change) and hold. **OQ = ∅. T3
waits on the owner.** Still un-folded: the source-of-truth discussion.
**Executive order 2026-12-01 (R8):** T3+T4 compressed, standing deferral over every phase, each question booked into `D`; then the verification stage. Ph1–5 built and verified on the test gate in the first runs. **Resumed 2026-12-01 after a usage-limit stop:** the shell's default Node was v18.17 (`Object.groupBy` missing → 41 wasm tests red); Node 22.23 installed by `nvm` per `.nvmrc` (the earlier runs used Node 24.11). Ph6 (builtins) and ph7 (`src/math.ts`, `evaluate` arms) were both in the tree; ph7 had 2 red tests, both test faults: an i64 grid input `-1n` not in unsigned form, and `Inf − Inf` + `ulp(0) = 0` in the ulp measure. The ph2 deep-`if` test called `parse` directly and overflowed the vitest fork's stack → now through `compileSource` (D9 path); its throw had also broken the next test (D10, shared parser). Measured ulps: sin 0.5009 · cos 0.5008 · exp 0.5007 · pow 0.5019. Proof scripts moved from an untracked root `scratchpad/` to `test/proofs/`. `npm run check` green (340 TS + 1503 scenarios + 394 rows + 33 expected failures + cargo), no e2e pin moved, differential regenerated + green → `verified:6`, `verified:7` (one check covers both; ph7 was started before ph6's boundary was recorded), `in-progress:8`.
**Correction 2026-12-01, found in ph8:** `verified:7` was recorded before the ph7 recompute item was checked. The proof driver fed `__rem_pio2_large` the integer of the bit pattern, not the float (`Math.fround(bits)` for musl's `u.f`), so its "recompute never fires" was false, and the list had no second pass. Re-run with the driver fixed (`test/proofs/rem-pio2-recompute.mjs`, the port split into `rem-pio2-port.mjs`, which also lacked musl's final `ih ? -y : y`): 834,072,613 large-path inputs, at most 2 passes, 167,772,586 recompute (k=1: 167,772,558 · k=2: 28), the chop always back to jz 3, the 24-bit break never. `src/math.ts` now unrolls one second pass per k (`MAX_K = 2`); `test/proofs/rem-pio2-list.mts` compares the list (through `mathModule`) with the port on all 834,072,613: 0 differences. Also: `resultTypeOf` typed comparisons by operand family (`f64.lt` → f64), invisible to the interpreter, invalid wasm — fixed. `evaluate`'s `sin`/`cos` bits moved on recompute inputs; ulp maxima unchanged (sin 0.5009). The ph7 gate re-ran green inside ph8's.
**Ph8 built 2026-12-01:** `encodeMath` (list → wasm, locals regrouped by type), `$sin $cos $exp $pow $mod` after `$reset` (only those called), tables as one active data segment each (8-aligned), `MODF` (exact remainder, 10 unrolled 28-bit steps, no loop), math nodes in the depth bound, `mathModule` for the proofs; every `Op` lowered (`never` check). `CLAUDE.md` §10 commitments 3/5/6 amended; `README.md` layout + host contract. Sizes: delta 551 B · interpolate 29,083 · oscillate 13,211 · projectile 5,354 · ramp 12,449 · scene 12,520. Gate `wasm: transcendentals and examples` 8/8; one negative control (`f64.trunc` → floor opcode: per-op test red, reverted). `npm run check` green (348 TS + 1503 scenarios + 394 rows + 33 expected failures + cargo), differential regenerated + green → `verified:8`, `in-progress:9`. The 2³² run (sin, cos, exp: interpreter vs module, `test/proofs/math-exhaustive.mts`) started 04:23, ~5 h on 6 workers.
**Ph9 built 2026-12-01:** `$fresh` (mut i32 global, set by `$init`, cleared at the end of `$fill`), per-slot change bits (state: bits vs `last[i]`; static: `$fresh`; snapshot: `$fresh`, or bits vs the old slot on the rising-edge write), the OR chain per leaf, skipped leaves seeded into the memo from `out[k]`, changed leaves run on their own turn (no memo store). Debug build `toWasm(bc, { stats: true })`: `counts[0..3L)` last, increments on run / skip / a `Call` miss into a leaf, `stats()` in `loadWasm`. **Diverged:** the host table carries `countsOffset:u` after `flags` in a debug build — the RFC's table spec named no way for the loader to find `counts[]`, and it cannot be derived (memo and tables before it are sized by the code). Gate `wasm: skip unchanged leaves` 9/9; negative control (`i32.ne` → `i32.eq` in the state compare: 6 of 9 red, reverted). `npm run check` green (357 TS + 1503 scenarios + 394 rows + 33 expected failures + cargo), differential green → `verified:9`. Verification stage next; T7 after it.
**Verification stage 2026-12-01 (METHODOLOGY §1→§7), then T7 → `implemented`:** new area "The language's math and the WebAssembly module" in `e2e/CASES.md`: MATH-01..09, WASM-01..11, NA-18 (21 rows: 3 covered by 14 scenarios in `e2e/features/math.feature`, 16 n/a naming their vitest tests, 2 gaps: WASM-10 P3 host writes into read-only regions, WASM-11 P2 engines with a smaller stack — accepted cost). No defect found; no `@bug`. Negative controls: 3 wrong values in math.feature (3 of 14 red), the opcode walker (red), reverted. Test-design finding: two non-functional Requirements had no test → new walker test (no `loop`/`memory.grow`, constant addresses). Final gate: 358 TS + 1517 scenarios + 415 rows + 33 expected failures + cargo + differential, all green. Requirements all ticked but the 2³² one: at close 60 of 768 slices, 0 differences, no error. The run (pid 78523, started 04:23) logs to `/private/tmp/claude-501/-Users-intaniger-works-ride/be07eae3-4cca-45fb-b065-91145831bbcc/scratchpad/exhaustive.log`; a detached waiter copies the log to `test/proofs/math-exhaustive.result.txt` when it exits. It is done when each function reports 4,294,967,296 inputs, 0 differences, and the log has no `ERROR` line (a worker that fails to load drops its slice from the totals). Its workers load `src/math.ts` and `src/wasm.ts` per slice: do not edit those two files until it ends. **T8, then T9, wait on the owner: nine questions in `D`.** **Committed on the owner's order 2026-12-01 and pushed to `origin/main`** (departs from R6 on that order, as before): `feat(delta)!` snapshot index + `Manifest.blocks` · `feat(math)` · `feat(wasm)` · this docs commit. Each code commit gated in a clean worktree (`tsc`, `npm run check`, build, differential, runtime, codegen unchanged). Not one commit per phase. Status stays `implemented`; the 2³² run was still going at commit time, so its result file is not in the tree.
**Owner order 2026-12-01, after `implemented`: the `e2e/` suite runs on the compiled module.** New `wasm` profile in `e2e/cucumber.mjs` (world parameter `backend: "wasm"`) + `npm run test:e2e:wasm`, in `npm run check` after `test:e2e`. `e2e/support/backend.ts`: `init` → `toWasm` → `loadWasm` → `init`, a release build (frames, `snapshots()`) and a debug build (`stats()`) drawn in lockstep, frames must be `isSame`; a `toWasm` refusal fails the step, no fallback to `evaluate`. No sentence, expected value or row id changed; the two `initialised` doc comments name the backend (vocabulary regen). 1517/1517 on wasm = 1517/1517 on `evaluate`; no scenario hit the depth refusal. Negative controls: release frame +1 → 623 red on wasm, 0 on `evaluate`; `backend: "wsam"` → loud error; skips +1 → 24 red (memo/harness totals). Gate 23.9 s, the wasm run ~3.3 s of it. Docs: `CASES.md` (header paragraph, WASM-01/03/08 reasons, a note under the module derivation), METHODOLOGY §3.11 (two backends, no cross-backend compare), `CLAUDE.md` §10 test block + six gate checks, `README.md` command table. **This answers one fork of the source-of-truth discussion by the owner's order: the gate runs both backends** (undo: drop `npm run test:e2e:wasm` from `check`). Still open: `evaluate`'s fate, `runtime/` retirement.
**Exhaustive run finished 2026-12-01 12:55:** `sin`/`cos`/`exp`, 2^32 inputs each, interpreter vs module: 0 differences, 768/768 slices, no error, 8.54 h on 6 workers. Requirement ticked in the RFC. Log: `test/proofs/math-exhaustive.result.txt` (joined the tree on the owner's later commit order).

`cucumber-e2e`: written 2026-11-29. OQ1–5 answered (T1), folded (T2): TS steps on `src/` via
`tsx` · joins `npm run check` · after `state-to-outputs` · `features/`. OQ6–7 answered (T1),
folded (T2): vocabulary generated from doc comments + checked in the gate · `is about` = half a
unit of the last written digit. 11 sentences / 13 registrations, 5 world slots. Priority 3 is the
agent's proposal. Collides with: `wasm-backend` + `interpolate` on `README.md`, `wasm-backend` on
`CLAUDE.md` §10, `wasm-backend` ph4 on `A` (D2 fix), `interpolate` on `X`
(`e2e/features/examples.feature` pins example values), and every repair of D3–D12 on `A` (it must
drop the `@bug` tag + `Fails with:` line).

**Executive order 2026-11-29 (R8), `cucumber-e2e`:** T3+T4 compressed, standing deferral over
every phase, each comprehension question booked into `D`. The owner also waived the dependency:
"`state-to-outputs` does not need an approval before test, test it NOW". Tested at `df70fb7`,
Node 22.18: `tsc` clean, 119 TS + 39 runtime + 3 differential + 1 doctest green, differential
regenerated. `state-to-outputs` stays `implemented` — this was a test order, not a T9. Added
order: build the case catalogue from the owner's methodology, aim at every edge case.
**Built, `implemented` (T7), 2026-11-30.** Commits: `bdff09b` runner · `a7f5a23` catalogue ·
`87125b5` vocabulary · `0b9829f` gate · `1bd1721` doc fix · `f7e1e23` move to `e2e/` · `e55ba56`
lockfile. The first four each gated in a clean export. Catalogue: 173 rows, 610 scenarios (552
must pass, 29 `@bug`, 29 `@must-fail`).
**Owner order 2026-11-30:** the suite lives in the root folder `e2e/`, in this repository, no
submodule. So the branch was fast-forwarded into local `main` **before T8/T9** (departs from R6
on that order) and the worktree removed. Not pushed. This also replaces OQ5 (`features/`).
Status stays `implemented`: four questions in `D`, none answered. **T8, then T9, wait on the
owner.** Branch `worktree-cucumber-e2e` still exists, fully merged.

`interpolate`: written 2026-11-29 from the owner's interpolate proposal + decision page
(https://claude.ai/artifact/UkzGHnpN248BTjzhaocJjB). Picks I1 (a) no chains first · I2 (c) force
`d` at `b` · I3 (a) linear default · I4 (c) symbol form · I5 (b) = the existing D1 ruling, no new
work here. OQ1–2 answered 2026-11-29 (T1), folded (T2): curve = `[gentle]` · each spring stretched
to settle at `b` (factors 2.273 / 2.154 / 2.378 / 2.897). OQ = ∅.
**Executive order 2026-11-30 (R8):** the owner compressed T3+T4 into one event and granted a
standing deferral over every phase ("every phase continuously, no T5 interruption"). `proposed →
in-progress:1`. The order waives the dep on `state-to-outputs` `approved` (that dep was the
agent's proposal). Each phase still runs `npm run check`; each comprehension question is booked
into `D`. No commit was ordered. **Built, `implemented` (T7), 2026-11-30.** Committed on the owner's order, on branch
`interpolate` (not `main`, not pushed), one commit per phase, each gated in a clean export:
`b9e6231` linear · `55af18c` springs · `5d141be` docs + edge cases. Final gate: 142 TS + 678
scenarios + 200 rows + 39 runtime + 4 differential + 1 doctest. `runtime/src` untouched. Behaviour rows
`INT-01..26` + `EX-06`. Open: `INT-04` pinned (`NaN` input gives `d`; owner ruling wanted) ·
`INT-26` gap P2 (compile accepts past `MAX_FRAME`/`MAX_CALLS`). `e2e/METHODOLOGY.md` + the
`feedback_tests_from_a_case_catalogue.md` line came from another writer (`ff003e0`), not this build. **T8, then T9, wait on the
owner.** Lowers to existing ops: no `R` `V` `E`. Priority 4 + dep on `state-to-outputs` `approved` are the
agent's proposal. Collides with: `state-to-outputs` on `G` `g` `C` `T` `X` `D` (until T9) ·
`wasm-backend` on `T` · `cucumber-e2e` + `wasm-backend` on `README.md`. Since 2026-11-30 also owes
rows in `e2e/CASES.md` + scenarios (surface `A`); `e2e/features/examples.feature` pins `X` values.
**Behaviour rows completed 2026-11-30 by `e2e/METHODOLOGY.md`, uncommitted on `main`:** `INT-01..46`,
220 rows, 818 must-pass + 8 `@bug` + 29 `@must-fail` scenarios. Found **D13** (`INT-41`) and
**D14** (`INT-43`), both against ticked Requirements; owner question 7 in `e2e/CASES.md`. New gap
`INT-45` P3 (three curves in no example, so Rust never runs them). `e2e/cucumber.mjs` gets
`not @bug` back (dropped in `ecca4c7`). No `src/` change.

### Known defects, no plan written yet

**D24, found 2026-12-06 by the `math-stackify` sample run; a fault of the `wasm-backend` proof
driver.** The worker threads of `test/proofs/math-exhaustive.mts` cannot resolve
`'../../src/math.js'` on Node 22.18.0 (the mise pin): tsx's TypeScript resolution does not reach
`node:worker_threads` workers there, so every slice errors with `Cannot find module
'…/src/math.js'`. Measured: 22.18.0 fails, 22.23.5 and 24.11.1 work (the 2026-12-01 full 2^32
run used 22.23.5). The script's header states the requirement. No `@bug` scenario: no step or
vitest test runs the proof driver. A repair is a driver change (workers that resolve under any
Node ≥ 22, or bytes passed in), not a language change.

**D21 closed 2026-12-06 by `publish-package` ph1** — `package.json` names `out/src/…`, the build
copies the worker beside it, and `test/package.test.ts` holds the built layout (loads by name,
60 deep, no private path, types resolve). The report as filed:
**D21, found 2026-12-01 by the user-guide work; the package layout.** `import('moveby-lang')`
fails with `ERR_MODULE_NOT_FOUND`: `package.json` `main` and `exports` name `out/index.js`, and
`tsc` writes `out/src/index.js` (`tsconfig.json` `rootDir: "."`). The build copies
`parse-worker.mjs` to `out/`, and `compileSource` looks beside `out/src/index.js`, so in the built
package an expression 200 parentheses deep gets "nests deeper than the compiler can read (Cannot
find module …)". The tests run on `src/`, so the gate stays green. `vitest.config.ts` maps
`moveby-lang` to `src/index.ts` for the samples in `guide/examples/`: remove that alias with the
fix. `guide/troubleshooting.md` lists this as B1. **No `@bug` scenario yet:** no step reads the
built layout.

**D22 closed 2026-12-07 by `publish-package` ph3** — `InitError` carries `path` and leaves `name`
at the default `Error`, the shape `DrawError` has; `test/compile.test.ts` (`init: a missing using
value gives an InitError with path`) holds it, the wasm twin and the three old `name` assertions
moved to `path`, `NA-02` amended, `engines.mjs`'s expected output updated, guide B2 removed. The
report as filed:
**D22, found 2026-12-01 by the user-guide work; `F`.** `InitError` declares the missing path as
`name` (`src/evaluate.ts`), so it overwrites `Error.prototype.name` and gives no `path`:
`init` on `using { k }` with no value throws with `name: "k"`, `path: undefined`. `DrawError`
uses `path`. `guide/troubleshooting.md` lists this as B2; `guide/examples/engines.mjs` prints it,
so the fix turns `test/guide.test.ts` red until the page is updated. **No `@bug` scenario yet:**
no step reads an error's properties.

**D23, found 2026-12-01 by the user-guide work; the package exports.** `package.json` `exports`
holds only `"."`, and that entry imports `langium` and `node:worker_threads`. A browser host that
needs only `loadWasm` or `decodeHostTable` must import `out/src/wasm.js` by file path. Not tried
in a browser. `guide/troubleshooting.md` lists this as B5. **No `@bug` scenario:** it is a missing
entry, not a wrong result.

**D20, found 2026-12-01 by the `modules` ph5 bundle smoke; a fault of `vscode-lsp`.** The
extension bundle has no deep-stack thread. `editors/vscode/package.json` `build` writes
`dist/extension.js` and copies `parse-worker.mjs`, which imports `./index.js` (then the same
after registering `tsx`): neither file is there. Repro: ask for a definition in
`let g a = a` / `out field y = g((((…400 deep…1…))))` — the bundle gives nothing, at `HEAD`
too, and a shallow file gives its target. Stage: parse retry. **No `@bug` scenario:** no
sentence drives the editor (`GAP-08`), and no vitest test either.

**D19 repaired 2026-12-01 in `retire-runtime` ph4** — `toWasm` now refuses with
`too_many_params`, `too_many_locals` or `body_too_long` before it encodes anything
(`moduleLimits`, `src/wasm.ts`); WASM-12..14 (`wasm-limits.feature`) and `toWasm limits` (vitest)
hold it, with a loading twin at each boundary. The report as filed:
**D19, found 2026-12-01 by a `retire-runtime` probe; a fault of `wasm-backend`.** A program
with more than 1,000 dynamic inputs, `using` inputs or parameters of one `let` compiles,
`toWasm` returns a module, and `loadWasm` throws `CompileError` (`param count of 1001 exceeds
internal limit of 1000`), with no stable code. 50,000 `out field` leaves fail the same way
(`local count too large`); 1,000 params and 49,000 leaves load. The 1,001-parameter `let` runs
on `init`. Measured on Node 22.23. Fix planned: `retire-runtime` ph4. **No `@bug` scenario
yet:** the behaviour suite has no step that states a `toWasm` refusal; ph4 adds one.

**D18, found and closed 2026-11-30 by `leaf-memo` ph1** — a short state in a `delta` program
was not refused when a block was on. The step's write `record[f.snap] = …` grew the record to
full width before `evaluate` checked its length, so `draw` returned a frame on a misaligned
record and stored a wrong snapshot. Measured before the build, in a process of its own:
`state { time, a }`, `WHEN time > 1 { y = delta a }`, `draw([5])` returned `{ y: 0 }` and
stored `a: 0`; the next `draw([5, 7])` gave `y = 7`, where a clean instance gives `0`. The
RFC already ordered the length check first, so the build closes it: a refused frame now leaves
the instance as it was. Found by a probe, not by a case. The vocabulary cannot send a short
state (NA-04), so the pin is vitest, `draw skips unchanged leaves`.

Measured 2026-10-25, Node 22.18. Details + repro: `wasm-backend.md` §Context.

- **D1 closed 2026-12-01 by `retire-runtime` ph8** — `max`/`min`/`clamp` on NaN gave the
  other operand in the Rust crate only. The crate is deleted; `evaluate` and the module follow
  the rule (NaN propagates, owner 2026-10-25; BIF-04 on both backends).

**Repaired 2026-11-30 in `delta` ph1** — D17/D8, the same fault: `draw` now takes exactly
the declared state fields before it appends the static values (`src/evaluate.ts`), so an
extra element moves nothing. Test: `test/compile.test.ts`, `delta: one block` (DELTA-12).

**Fixed 2026-11-30** — owner order, no RFC; `npm run check` + regenerated differential green.
D2 `mix` rounds `1 - t` (`src/evaluate.ts`, `Mix`). D3 a fresh slot per `let`, the name
restored after its body (`src/compile.ts`, resolve). D4 a function may not take a builtin's
name (`src/compile.ts`, collect). D5 frame writes go through `defineProperty`
(`src/evaluate.ts`). D6 `init` reads own keys only (`src/evaluate.ts`). D7 builtin lookup by
own key (`src/compile.ts`, `builtinOf`). D9 `compileSource` catches the deep-parse
`RangeError`, resets the services, and re-runs parse+compile on a 128 MB-stack worker
(`src/index.ts`, `src/parse-worker.mjs`; `npm run build` copies the worker to `out/`). D11
zero-argument calls memoized per frame (`src/evaluate.ts`). Their `@bug` tags, `Fails with:`
lines and CASES.md defect notes are gone.

Found by `cucumber-e2e`, measured 2026-11-30, Node 22.18, `df70fb7` sources. Still open:

- **D10** after a deep-parse throw, the next compile of a valid program is rejected ("declares
  no output"): shared parser (`src/index.ts`). `F`. **No test anywhere.** D9's fix resets the
  services on the deep path, which covers the one throw it catches; the fault itself is
  untested.
- **D12** parse time of nested calls grows >2× per level: `abs` depth 8 = 61 ms, 12 = 1.1 s,
  14 = 5.3 s, then heap exhaustion. Same for user functions. `G`/`F`. **No test anywhere.**

Found by the `interpolate` behaviour rows, measured 2026-11-30, Node 22.18, `eef2efa` sources.
Both were the lowering's `u = (x - a) / (b - a)` taking a sign or a NaN that the end rule
does not (`src/compile.ts`, `emitInterpolate`). Both are linear and spring alike.

- **D13** an empty range from `+0` to `-0` runs its step backward: `b - a` is `-0`.
  `state { x, k } out field y = interpolate x: k..-k -> 1..2`, `k = 0`: `x = -1` → 2, `x = 1` → 1
  (handbook §04 `a == b` row: 1, 2). `C`. `@bug @D13` on `INT-41`.
- **D14** the input at the infinite `a` of a non-empty range gives `d`, as does
  `+Infinity..+Infinity` at a finite input: `x - a` or `b - a` is NaN. `interpolate x: a..0 ->
  1..2`, `a = x = -Infinity` → 2 (handbook: exactly `c` at `a`, so 1). `C`. `@bug @D14` on
  `INT-43`. Not `-Infinity..-Infinity` at `-Infinity`: that range is empty, and `d` is right
  there (`INT-42`), so a repair must keep it.

**Repaired 2026-11-30** — owner order ("fix the `@bug` scenarios of
`e2e/features/interpolate.feature`"), no RFC; the fork in CASES.md question 7 closed with it:
the compiler changed, the handbook stands. The end rule now runs before the lowering in
`emitInterpolate`: `a == b` is a step on `x < a` directly (`Eq` + `Lt`, still six slots per
form), then `x == a` gives `c` exactly, then `u` and its two tests as before. The rule's value
at an infinite `a` and at `+0..-0` no longer rides on the division, and every silent path is
bit-identical. `@bug @D13` / `@bug @D14`, their `Fails with:` lines and the CASES.md defect
notes are gone. No `src/` file but `compile.ts`, no `runtime/src` change.

Found by the `e2e/METHODOLOGY.md` walk of every area but interpolate, measured 2026-11-30,
Node 22.18, `3c5ea26` sources; the Rust side in a scratch copy of `runtime/`. **Nothing left
open.**

**D16 closed 2026-11-30** — the owner answered question 8: **`1`**. IEEE `pow` and `runtime/`
stand; the handbook needs no change. `src/evaluate.ts` (`Pow`) now special-cases ±1 to a NaN or
infinite power — `Math.pow` gives `NaN` at exactly those five cells; `@OP-07` asserts `1`, and
its title no longer says "today". The wasm-backend plan's `Math.pow` import owes the same
special case, noted in the plan. Gate + regenerated differential green.

**D15 repaired 2026-11-30** — owner order ("fix the `@bug` at `limits.feature`"), no RFC; the
repair fork went to the owner, who picked **remove the ceiling** over init-time structural
checks and over extending D11's memo to argument calls. `steps` / `LIMIT` and the throw are
gone from `src/evaluate.ts`: a legal program's work grows with the path count of its call
graph, so no fixed ceiling spares every legal program, and §10 commitment 8 permits no
draw-time error. Termination is trusted from the compiler (forward jumps only, acyclic calls —
the facts `runtime/src/verify.rs` proves). The vitest unit test that pinned the ceiling for
hand-built bytecode is deleted; `docs/06-runtime.md` and the CASES.md harness note reworded;
`@bug @D15` and its `Fails with:` line are off LIM-06. No `runtime/src` change.

**Tag filter, owner decision 2026-11-30: `e2e/cucumber.mjs` stays at `not @must-fail` — do not
restore `not @bug` again.** This supersedes the twice-recorded restore above (committed in
`c27a279`). With no `@bug` scenario left, both filters behave the same; if one is filed later,
the gate's main run includes it and goes red there. Counts after the repair: catalogue 257
rows, 1338 scenarios that must pass, 29 `@must-fail`, no `@bug`. Committed `f58333c` on
`e2e-methodology-walk`; fast-forwarded into local `main` on the owner's order, no PR (departs
from R6 as before, 2026-11-30). `origin/main` not pushed.

Same walk, 2026-11-30: `e2e/cucumber.mjs` had lost `not @bug` again (`de55060`, the filter read
`" not @must-fail"`); restored to `not @bug and not @must-fail`. Catalogue 257 rows, 1337
scenarios that must pass, 1 `@bug` + 29 `@must-fail`. No `src/` or `runtime/` change.
Committed `c27a279` on `e2e-methodology-walk`.

### Known gap, no plan written yet

**Rewritten 2026-12-01 by `retire-runtime`.** The seam this section described — a TypeScript
object on one side, a Rust struct on the other, bridged only by the differential test — is gone:
`wasm-backend` ships a `.wasm` module with its host table, and `retire-runtime` deleted the crate
and moved its verifier to `src/verify.ts`. Multi-file `import` and `move` are built (`modules`).

What stays open, with no plan:

- **A check of a `.wasm` file from another source.** The verifier reads bytecode; `loadWasm` reads
  a module, and only the engine's validator checks it (`docs/05-verification.md` §07, VER-09).
- **A bytecode wire format**, only for a host that wants bytecode rather than a module. Its reader
  takes untrusted input, so it hands the result to `toWasm`, `init` or `evaluate`, which verify.
- **A CLI** that compiles a `.moveby` file to a module.

## Status values

`proposed` · `answered` · `accepted` · `in-progress:N` · `verified:N` · `implemented` ·
`in-review` · `approved`

`accepted` is the only state `begin` is defined from. `approved` is terminal, and shipping
happens after it.

## Notes

- The gate is `npm run check`. It must be green at every phase boundary (`CLAUDE.md` §9: the
  test gate is never deferrable).
- A change to the instruction set owes its stack effect in `src/verify.ts`, an arm in
  `src/evaluate.ts` and a lowering in `src/wasm.ts`; `tsc --noEmit`, the first step of the gate,
  names each one that is missing (`CLAUDE.md` §10). The differential test was retired with the
  crate on 2026-12-01 (`retire-runtime`).

`inputs-rename`: written 2026-12-01 from the owner's decisions in the module design thread
(`state` → `dynamic`, `static input` → `using`, API renamed too). Behaviour-neutral; gate: same
`toWasm` bytes for every example. OQ1 (a) table spellings · OQ2 (a) old spellings removed —
answered + folded 2026-12-01 (T1, T2). Decision page:
https://claude.ai/artifact/RzNkFnKyZ2Ej6VWmMCZN1a. Priority 10 is the agent's proposal. Collides
with `instance-memory` (`proposed`) on `F` `E` `T` — not live. **Executive order 2026-12-01
(R8):** T3+T4 compressed, standing deferral over every phase, then the verification stage.
Pre-flight: OQ = ∅; nobody mid-phase (every other plan at a boundary); baseline `npm run check`
green (358 TS + 1517 scenarios ×2 backends + 415 rows + 33 expected failures + 12 differential +
55 runtime + 1 doctest); example `toWasm` digests recorded before any edit
(`test/fixtures/example-module-digests.json`, new). Phases built 2026-12-01 in one run; each
`npm run check` green at its boundary; each comprehension question booked into `D` above.
Phase 1 (`410cfa3` with ph2): the keywords in the grammar (+ `langium:generate`), every program
(examples, features, test strings, docs, README, CLAUDE.md §10), the editor (TextMate keywords,
`core.cjs` scanner/hover/completions, `core.d.cts`, `extension.js`), the diagnostics that quote
the old spellings, vitest `rename: keywords` (5 tests incl. the byte-identity check), CASES rows
IN-16..19 (IN-16's reserved-slot outline was folded into DIAG-08 per §6 — the outline gained
`dynamic`/`using` blocks and lost the three stale ones). Five T5' self-loops, all test-side
pins: two vitest message pins, four link-span shifts (`dynamic` is 2 chars longer), the editor
word-literal bound 16→15, one name collision in a new test, one fixture URL. Phase 2: the API
table — Bytecode/Manifest/HostTable fields, `Op::LoadInput`, `EvalError::InputTooShort`
(`input_too_short`), `using_missing`, `UsingValues`, `record_width`; the two step sentences
(+ vocabulary regen, and the `featureCases` harvester that matches the sentence text); the
short-record message; differential regenerated (12 green); CLAUDE.md §10 commitment 8; vitest
`rename: api` (4 tests). Committed `410cfa3` on the RFC's order ("commit with `!`"), one commit
for the whole rename, 65 files. The old-name search over `src`, `runtime/src`, `e2e`, `docs`,
`README.md`, `CLAUDE.md` §10 and the editor sources finds nothing (kept on purpose: `bad_state_index`,
`stateWidth`, `spans.state`/`.static`, `toStateRecord`, the Rust `state` parameter, and IN-16's
rows quoting the old spellings — none is a renamed name). **Verification stage 2026-12-01
(§1→§7):** rows IN-20/21 (`n/a`, naming the vitest owners) + the area close-out: coverage per
§3 row, traceability, five negative controls (NC1 the EOF message, NC2 a wrong value, NC3 the
sibling refusal, NC4 the absence, NC5 a perturbed digest — each red, then restored), no defect,
one stale docs/03 `main` row recorded (disagreement, code wins), one test-design finding (the
`featureCases` harvester matches the step sentence; its `>8` floor caught the silent zero).
Final gate: 366 TS + 1508 scenarios ×2 backends + 421 rows (336 covered, 85 n/a or gap) + 33
expected failures + 12 differential + 55 runtime + 1 doctest, all green. **`implemented` (T7).
T8, then T9, wait on the owner: two questions in `D`.** The rename commit `410cfa3` went up with
the phase-2 gate; this bookkeeping (board, RFC status, the verification rows in `e2e/CASES.md`,
memory) and the push to `origin/main` were done on the owner's explicit order 2026-12-01
(departs from R6 on that order, as before).

`nested-inputs`: written 2026-12-01 from the owner's picks N1–N6: groups (`camera { x, y }`) for
`dynamic` and `using`, `init`/`draw` take nested objects, the loader maps paths to slots once.
OQ1 (a) `dynamic_missing` · OQ2 (b) a non-number leaf is missing — answered + folded 2026-12-01.
2026-12-01, later: owner chose every object kind is a call (`image(<using leaf>)`), call
names form an enum numbered in the manifest. New ph2 (kinds as calls); old ph2 is ph3. OQ3–OQ8
answered + folded 2026-12-01, all (a): sorted names · `$kind` is the number · arg = literal or
`using` path · full path · `name()` legal · `$kind` every frame. **OQ = ∅; T3 waits on the owner.** Breaking: `draw` takes an object (135 call sites in `test/`); every bare kind and `$kind`
assertion is rewritten (~52 + ~56 sites). `modules.md` example and redesign doc J, O′ amended.
Priority 11 is the agent's proposal. Depends on `inputs-rename`. Collides with `instance-memory`
on `F` `T`.
**Executive order 2026-12-01 (R8):** T3+T4 compressed, standing deferral over every phase, then
the verification stage. Pre-flight: OQ = ∅; nobody mid-phase; baseline `npm run check` green.
Built in one run; each named gate green (`nested: source` 9/9 · `kinds: calls` 11/11 ·
`nested: host` 10/10), each `npm run check` green at its boundary; each comprehension question
booked into `D` above; two T5′ self-loops in ph1, both test-side. Phase 1: groups in the
grammar, dotted leaf paths, per-segment links, the diagnostics, editor outline. Phase 2: kinds
as calls, the enum in `manifest.kinds`, `$kind` the number, host table v2, digests re-recorded.
Phase 3: `inputPlanOf`/`readInputValues`, `DrawError`/`dynamic_missing`, nested `init`/`draw`
on both paths, own keys, `f32` per slot; e2e support builds nested objects (`defineProperty`
own keys). Verification stage: NEST-13..16 + KIND-01..03 + OBJ/DIAG/WHEN/IN rewrites, positive
controls, IN-13 group rows, METHODOLOGY §3.9 corrected, GAP-04 closed at the API (P3: the steps
cannot send one), five negative controls each red then restored, deep-group parse measured (no
D12 sibling), differential regenerated byte-identical, **no defect**. Final gate: 391 TS +
1518 scenarios ×2 backends + 440 rows + 33 expected failures + 12 differential + 55 runtime +
1 doctest. **`implemented` (T7). T8, then T9, wait on the owner: three questions in `D`.**
**Committed on the owner's order 2026-12-01 as `7ae59ae` (`feat(lang)!`) + a docs commit,
merged to local `main` and pushed to `origin/main` (departs from R6 on that order, as
before).** The example digests are the kinds-as-calls baseline now; a future format change
re-records them with the same note.

`modules` (planning note; the build record is under the table above): written 2026-12-01. OQ1–12 answered + folded 2026-12-01: imports read no
input · `import as` · no parent override of a child output · outputs in place of the `move` line ·
one program per file · one `delta` ordinal · resolver callback · `with` may call a `let` with no
`dynamic` read · `move`/`with`/`as` reserved · editor crosses files · the root declares only what
reads or passes · a middle file declares what it passes · OQ13 (a) every `move` names every
`using` input (set, or a bare name to pass; a left-out name is an error). OQ14 (a) a file may declare
part of a group · OQ15 (a) no `$` in an input name. OQ = ∅. 5 phases. Priority 12 is the agent's
proposal. Depends on `inputs-rename` and `nested-inputs`. Collides with `instance-memory` on `F`
`T`. Not committed.

`retire-runtime`: written 2026-12-01 from the owner's request ("Since wasm-backend is
implemented, I want rust runtime removed"). Answered + folded 2026-12-01 over two rounds: OQ1 (b)
port the verifier to TS (`src/verify.ts`) · OQ2 (a) `evaluate` stays · OQ3 (a) handbook parts 5–6
rewritten · OQ4 (a) `input_too_short` · OQ5 (c) the 3 Rust debt questions void, confirmed after
OQ1 (closed on this board at ph8) · OQ6 (a) no Rust size limits; module limits only · OQ7 (a)
check the fields Rust never had · OQ8 (a) `init` + `evaluate` verify too. Added under OQ7 (a) by
the agent: input paths unique and prefix-free (`bad_input_path`). 10 phases: ph1–3 verifier, ph4
module limits (closes D19), ph5 guard, ph6 code, ph7 test map, ph8 delete (closes D1), ph9–10
text. **OQ = ∅; T3 waits on the owner.** Decision page
https://claude.ai/artifact/VQqEjLXvrnE2vxmrGG3mSE. Priority 13 is the agent's proposal.
`nested-inputs` landed (`7ae59ae`); the plan's citations are of that commit. Collides with:
`instance-memory` (`F` `T`; ph9 removes its ph2) · `modules` (`C` `D`; ph9) · `wasm-backend`
(`implemented`, T8/T9 pending; ph9 rewrites §10 lines it amended). Not committed.

`publish-package`: written 2026-12-02 from the owner's request ("write a plan for setup before publishing `ride` package"). Measured in scratch copies, nothing changed in this tree: `npm pack --dry-run` today lists 418 files (84 under `.claude/`) and no `out/`; a corrected package (50 files) loads by name on Node 22 and bun, and compiles a program 60 deep. OQ Q1–Q7 answered 2026-12-02 in one paste (T1, folded T2): publish (56 amended) · `@i7r.tech/moveby-lang` (the name passes npm's `validate-npm-package-name`; the owner owns the `@i7r.tech` scope) · Apache-2.0 · README + `guide/` · the `bun` line stays · fix D22 before the first publish · reword the comments. Decisions 90–96. **T3 waits on the owner.** Priority 14 is the agent's proposal. Collides with: `instance-memory` (`F`), active since Q6 = (a). Overlaps `package.json` with `retire-runtime` (`implemented`, T8/T9 pending; its ph1 and ph8 wrote that file). The agent never publishes. Consumer: `~/works/moveby` row 11, Q54. Queue page: `publish-package-queue.md` (this harness publishes no claude.ai artifact) — now the record of round 1; its picks block holds only T3. Not committed.

`math-stackify`: written 2026-12-02 from the owner's pick of option (c) ("(c) sounds good. Let's write an RFC") after two questions in the thread: can LLVM shrink the module, and can `wasm-opt` join the pipeline. Measured at `d694e20`, Node 22.23, nothing changed in this tree: `sinf`/`cosf` are 11,359 bytes each and SSA (`cosf`: 1,002 of 1,205 `local.set` read once); `wasm-opt -Oz` takes ramp 12,521 → 4,616 but merges full.beat4's 805 functions into 26 (the depth bound then describes another module); with inlining off, 4,751. The prototype pass (in the session log) halves `sinf`/`cosf`/`powf`, frame cost `sinf` 7,248 → 1,292, 0 bit differences on 200,000 random inputs per function. One phase. OQ1 answered 2026-12-06 and folded ((c): the sample run — every special pattern,
every 64th pattern of the rest, about 12 minutes on 6 workers; Decision 5, Phase 1,
Requirements, Non-goals); decision page `math-stackify-queue.md` records round 1 answered,
T3 left. **T3 waits on the owner.** Priority 15 is the agent's proposal. Collides with `publish-package` (`proposed`) on the `src/**` comments (its Q7) and `CLAUDE.md` §10, and with `instance-memory` + `publish-package` on `T`; not live. Not committed.

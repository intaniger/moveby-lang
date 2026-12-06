# publish-package

> Prose only. The status lives on the board (`_index.md`). Written in ASD-STE100 (`CLAUDE.md` §5).
> The facts below were measured on 2026-12-02 on Node 22.23.5 and bun 1.3.10, at `d694e20`. Each
> one was run in a scratch copy of this repository. Nothing in `~/works/ride` was changed by the
> measurements.

## Status — latest (2026-12-07)

**`implemented` (T7). T8, then T9, wait on the owner: four questions in `D`** (one per phase,
booked at each boundary under the standing deferral; none answered). No commit ordered; all work
is uncommitted on `d694e20`.

What shipped, phase by phase:

- **ph1** — `main`/`exports` point at `out/src/…`; the build cleans `out/` first and copies
  `parse-worker.mjs` beside `out/src/index.js`; `files: ["src", "out/src"]` (the tarball measured
  50 files, the RFC's number). `test/package.test.ts` builds, packs, unpacks, and reads the
  package with no network. D21 closed. Guide B1 removed across five pages; `installation.md`
  imports by name after a folder install.
- **ph2** — `name` → `@i7r.tech/moveby-lang`, `LICENSE` (Apache-2.0) + the `license` field, the
  description rewritten to the named-outputs form, `files` gains `guide`. `README.md`'s 13
  `docs/`+`e2e/` links made absolute; the four guide `../docs/` links now resolve in-package or
  name the repository (the RFC counted five; the fifth, `guide/loading-the-module.md` →
  `../README.md`, resolves inside the package as shipped). The private comments say the rule: the
  two `.claude/` paths, ~20 `OQ`/`D` ids, the owner citations, and — folded into the same sweep —
  the `CLAUDE.md §10`/`commitment N` citations. The manifest test pins name, license, engines,
  description; the packed-list test is the exact allowed set; the packed README's links and the
  no-`.claude` scan are tested.
- **ph3** — the 24 export names pinned against the built package itself. D22 closed: `InitError`
  carries `path` and leaves `name` at the default `Error`; the wasm twin and three old
  assertions moved to `path`; `NA-02` and the catalogue's requirement map amended; `engines.mjs`'s
  expected output updated; guide B2 removed; the stale `guide/api/` regenerated.
- **ph4** — `prepublishOnly` = `build`, then `docs:api`, then `check`, pinned in order from the
  packed manifest. `CLAUDE.md` §10's test table names the package command.

**The build diverged from the plan once (T10, 2026-12-06).** Phase 2 as written would pack
`guide/api/` — npm packs a `files` directory wholesale, and no ignore mechanism reaches inside
(measured on npm 11.6.2, five variants; `.gitignore` removes nothing from a `files` entry). The
plan went back to `proposed`; Q8 asked the fork; the owner picked **(b)** — ship `guide/api/`
fresh, `docs:api` joins `prepublishOnly` (decision 116). The accepted cost: ~77 generated files,
about 1 MB unpacked, on every install — build-machine cost, not served-site cost. The other
accepted cost stands: after the first publish, every export and every error property is a public
promise.

Measured result at close: 532 vitest tests green (20 new: 9 package + the D22 test beside the
inherited baseline), 1734 behaviour scenarios ×2 backends, 551 catalogue rows (412 covered, 139
n/a/gap), 43 expected failures, 16 vocabulary — all green on Node 24.11.1. Eleven negative
controls, each red once; three test-design findings; no new defect. The owner never published;
`"private": true` stays. The checklist is in the plan, below.

## Summary

Today a user cannot install moveby-lang by name. The package does not resolve (D21, guide B1), and
`npm publish` would put the wrong files in the tarball: 84 files from `.claude/` (the memory notes and
the design documents), and no built code. This plan makes the package ready to publish. It fixes the
layout, limits the tarball to the files a user needs, pins the public API, and guards the publish with
tests. The agent never publishes. The owner runs `npm publish` after phase 4. The cost has two parts. After
the first publish, every export and every error property is a public promise. Each change in ride then
needs a new version number.

## Context

**Why now.** The moveby library (`~/works/moveby`) compiles scenes with this compiler. Its build
command must load the compiler (moveby row 11, `moveby-build`, Q54). A git dependency works today with
the `bun` line in `package.json` (`3f77e28`). An npm package removes the SSH key, and gives the compiler
a version number.

**What `npm publish` would do today.**

```
 ride/                                    the tarball today (418 files, 5.3 MB)
 ├── .claude/   (memory, design docs)  ──►  84 files   ✗ private notes
 ├── e2e/ experiments/ test/           ──► 254 files   ✗ not for users
 ├── src/                              ──►  14 files   ✓
 ├── out/       (git ignores it)       ──►   0 files   ✗ no built code
 └── package.json "private": true          npm refuses to publish
```

**Where each runtime looks, after the fix.**

```
                    import 'moveby-lang'
                             │ package.json "exports"
        ┌────────────────────┼─────────────────────┐
   "types"               "bun"                 "default"
   tsc                   bun                   Node 22
        ▼                    ▼                     ▼
 out/src/index.d.ts    src/index.ts         out/src/index.js
                                                   │ new URL('./parse-worker.mjs', …)
                                                   ▼
                                            out/src/parse-worker.mjs   (deep programs)
```

**What the measurements showed.**

| Measurement | Result |
|---|---|
| `main` and `exports` name `out/index.js`. `tsc` writes `out/src/index.js` (`tsconfig.json`, `rootDir: "."`). | The name does not resolve (D21). |
| The build copies `parse-worker.mjs` to `out/`. `compileSource` looks beside `out/src/index.js`. | A program 60 deep fails on Node 22: "Cannot find module …/out/src/parse-worker.mjs". |
| A package with `files: ["src", "out/src"]`, the paths set to `out/src/…`, and the worker copied to `out/src/`. | 50 files. Node 22 and bun compile the guide scene to the same 1037 bytes. A program 60 deep compiles on both. |
| The same package, checked by `tsc` with `skipLibCheck` off, `lib: ["ES2022"]`, for `bundler` and `nodenext` resolution. | 0 errors. The shipped `.d.ts` files name no `WebAssembly` type. |
| A narrower build, `rootDir: "src"` with `include: ["src/**/*"]`. | 2 errors. `src/wasm.ts` uses `WebAssembly.Module`. The type comes from `esbuild`, a transitive development dependency, not from `src/webassembly.d.ts`. |
| `src/` comments that cite a `.claude/` path, or a board id such as `D16` or `OQ7`, or "the owner". | 2 paths (`src/fold.ts:15`, `src/compile.ts:21`), about 20 ids, 11 owner notes. They ship as source text. |
| The package has no `license` field and no `LICENSE` file. | A user has no stated right to use the code. |
| `package.json` `description` says "a STATE record of numbers in, one number out". | The text is old. `README.md` and the guide describe named outputs. |
| `src/index.ts` exports 24 values. | After the first publish, each one is a public name. |

**Measured 2026-12-06, at the phase-2 build, on npm 11.6.2.** A `files` entry that points into a
directory packs that directory wholesale. With `guide` in `files`, or with any entry under it —
`guide/*.md`, `guide/examples`, even `guide/README.md` alone — all 107 guide files land in the
tarball, including the 77 of `guide/api/`, the git-ignored TypeDoc output. `.npmignore` does not
exclude it, and a `!`-negated pattern in `files` is not honoured. The `.gitignore` lines remove
nothing from a `files` entry: `out/src/` ships although `.gitignore` names `out/`. So the tarball's
contents depend on whether `docs:api` has run on the publishing machine. The copy on disk (built
2026-12-01 18:48) predates the last `src/index.ts` change and the `wasm.ts` rewrite of 2026-12-06;
its pages do not mention `verify` or `VERIFY_CODES`, which `src/index.ts` exports today.

## Decision

1. **Fix the layout in `package.json`, not in `tsconfig.json`.** `main`, `types` and `default` name
   `out/src/…`. The build copies `parse-worker.mjs` to `out/src/`. The build cleans `out/` first.
2. **Ship an allowed list.** `files` names `src`, `out/src` and `guide`. npm adds `package.json`,
   the README and the license on its own. A test pins the list of packed files.
3. **Keep `"private": true` until the owner publishes.** The flag is the last guard. The owner removes
   it in the publish commit.
4. **Pin the public surface** with a test of the 24 export names, and fix D22 first (Q6 (a)).
5. **The owner answered the seven forks on 2026-12-02** (decisions 90–96), and the eighth on
   2026-12-06 (decision 116). Decision 56 is amended: moveby-lang publishes. The name is
   `@i7r.tech/moveby-lang`. The license is Apache-2.0. `guide/` ships beside the README, with the
   generated `guide/api/` reference inside it, rebuilt fresh at publish. The `bun` line stays for
   good. The private comments are reworded.

## Architecture

| Option | Cost | Verdict |
|---|---|---|
| **Paths in `package.json` → `out/src/…` (chosen)** | `out/` still holds compiled `test/` and `e2e/`, but `files` ships none of it | One file changes. The measured package works |
| A new `tsconfig.build.json` with `rootDir: "src"`, so the output is `out/index.js` | A new config. A repair of `src/webassembly.d.ts`, because the narrow build exposes the `esbuild` type dependency (2 errors above). The guide's `out/src` paths change | A larger change for a cleaner folder. Lost |
| Remove the alias in `vitest.config.ts` (D21 says to remove it with the fix) | `npm test` then needs a built `out/`. The check gets slower and has a hidden step | Lost. The alias stays, and the new package test covers the built layout. The comment in the file changes |
| Publish `out/` only, no `src/` | The `bun` line breaks. The source maps point to missing files | Lost. `src/` ships |
| Build in an `npm install` script (`prepare`) | bun blocks a dependency's install scripts, and the build tools are not installed (measured: exit 127) | Lost |

## Non-goals

- **Publishing.** The agent never runs `npm publish`. The owner does it.
- **A browser entry point** (D23, guide B5). A new subpath in `exports` adds to the API. It does not
  break it. It can come in a later version.
- **Publishing from CI.** The repository has no CI. npm provenance needs a public repository (npm docs,
  "Generating provenance statements"). The repository is private.
- **The VS Code extension** (D20). It has its own bundle.
- **A change to the language, the verifier or the module format.**
- **The moveby side.** `moveby` switches its dependency after the publish. Its plan owns that step.

## Open questions

The owner answered Q1–Q7 on 2026-12-02, in one pasted list (T1), and Q8 on 2026-12-06 (T1). The
answers are folded below (T2). Decisions 90–96 and 116 in
`~/works/interactive-resume/docs/engine-library/10-decisions.md` hold the record;
`publish-package-queue.md` is the round's page.

**Q8 — answered (b): decision 116.** The package ships `guide/api/`, the TypeDoc reference,
regenerated fresh by `prepublishOnly`, which runs `build`, then `docs:api`, then `check`. The
exact allowed list admits all of `guide/**`, `guide/api/**` included. The build had stopped on
this fork (T10): npm packs a `files` directory wholesale, no ignore mechanism reaches inside, and
the copy on disk was stale — shipping it fresh is the only deterministic way to ship it at all.
The cost accepted: every install grows by ~77 generated files, about 1 MB unpacked.

**Q1 — answered (a): decision 56 is amended (90).** moveby-lang publishes. `@i7r/moveby` may
then depend on it, or still bundle it. Each ride change needs a version and a publish.

**Q2 — answered: `@i7r.tech/moveby-lang` (91).** The owner named the scope. The name passes
npm's package-name rules (`validate-npm-package-name`: no errors, no warnings; checked
2026-12-02). The owner owns the `@i7r.tech` scope, and the publish adds `--access public`.
Whether npm's organization form accepts the dot is visible only in the npm UI; the owner's
checklist checks it.

**Q3 — answered (b): Apache-2.0 (92).**

**Q4 — answered (b): `guide/` ships beside the README (93).** The five `../docs/` links in the
guide change. A README link that does not resolve inside the package is removed or made
absolute.

**Q5 — answered (a): the `bun` line stays for good (94).** bun runs `src/`; Node runs
`out/src/`. The repository's tests compare the two paths bit for bit. There is no 0.1.1.

**Q6 — answered (a): D22 is fixed before the first publish (95).** `InitError` gets `path` and
stops overwriting `name`. The cost is accepted: this plan collides with `instance-memory` on
`F`, so one of the two waits.

**Q7 — answered (b): the comments are reworded (96).** They say the rule, not the source. A
test then forbids `.claude/` in the packed text.

## Constraints

- **Commitment 1: the module and its writers add no npm package** (`CLAUDE.md` §10). This plan adds
  none. `langium` stays the one runtime dependency.
- **Fail loud.** The package test fails when a private path enters the tarball. It does not warn.
- **A comment that becomes false is corrected in the same change** (`CLAUDE.md` §11.3). The comment in
  `vitest.config.ts` about B1 changes in phase 1.
- **The gate is `npm run check`** at every phase (`CLAUDE.md` §10). The new test file joins `npm test`.
- **The owner publishes.** The agent never fires T3, T4 or T9, never publishes, and never closes a
  question by choosing (`CLAUDE.md` §2).
- **Write nothing in `~/works/moveby`.** Its row 11 reads the result.

## Phases

| # | what | writes | gate |
|---|------|--------|------|
| 1 | The layout and the first package test. Closes D21 | `package.json`, `test/package.test.ts` (new), `vitest.config.ts` (comment), `guide/troubleshooting.md` (B1), `guide/installation.md` | test: `npx vitest run test/package.test.ts`, then `npm run check` · comprehension: the worker path |
| 2 | The contents: the file list, the license, the description, the readers' files | `package.json`, `LICENSE` (new), `README.md`, `guide/*.md` (Q4), `src/**` comments (Q7), `test/package.test.ts` | test: same command · comprehension: what `files` adds and what npm adds on its own |
| 3 | The public surface: pin the 24 names. Fix D22 (Q6 (a)) | `test/package.test.ts`; `F` `src/evaluate.ts`, `test/`, `guide/examples/engines.mjs`, `guide/troubleshooting.md` (B2) | test: same command · comprehension: which name a pinned export list protects |
| 4 | The publish guard and the owner's checklist | `package.json` (`prepublishOnly`), `test/package.test.ts`, `CLAUDE.md` §10 (test table) | test: same command · comprehension: what `prepublishOnly` runs, and in which order |

**Phase 1 — the layout.** Steps:
1. Set `main` to `./out/src/index.js`. Set `exports["."]` to `types: ./out/src/index.d.ts`, `bun:
   ./src/index.ts`, kept for good, `default: ./out/src/index.js`.
2. Change `build` to: clean `out/`, `langium:generate`, `tsc`, then copy `src/parse-worker.mjs` to
   `out/src/`.
3. Add `files: ["src", "out/src"]`.
4. Write `test/package.test.ts`. A `beforeAll` runs `npm run build` and `npm pack`, unpacks the tarball
   into a temporary folder as `node_modules/moveby-lang`, and links `langium` from this repository. No
   network is used.
5. Update the comment in `vitest.config.ts`. Mark B1 closed in `guide/troubleshooting.md`. Update the
   build line in `guide/installation.md`.

Test gate. `npx vitest run test/package.test.ts` passes these tests, and `npm run check` is green:
- `package: the packed file list holds no private path` (no `.claude/`, `e2e/`, `test/`, `experiments/`);
- `package: the built package loads by name on node`;
- `package: a program nested 60 deep compiles from the package`;
- `package: the types resolve for a nodenext consumer with skipLibCheck off`.

Comprehension gate. The agent asks one unpredictable ≤3-line question about the worker: which URL
`compileSource` builds, and which line of `build` makes the file exist there.

**Phase 2 — the contents.** Steps:
1. Set `name` to `@i7r.tech/moveby-lang`. Add `LICENSE` (Apache-2.0) and the `license` field.
   Rewrite `description`. Add `repository` only if the owner wants a link to a private repository
   (it does not open for a reader).
2. Ship `guide/` beside the README (Q4 (b)). `files` gains `guide`; the generated `guide/api/`
   ships inside it (Q8 (b), decision 116) — it is rebuilt fresh by `prepublishOnly` in phase 4.
   The four `../docs/` links in the guide change. A README link that does not resolve inside the
   package is removed or made absolute.
3. Reword the private comments (Q7 (b)).
4. Replace the broad list test with an exact allowed list: `README.md`, `LICENSE`, `package.json`,
   `src/**`, `out/src/**`, `guide/**`.

Test gate. `npx vitest run test/package.test.ts`, then `npm run check`:
- `package: the file list is the allowed set`;
- `package: package.json names a license, the engines and a current description`;
- `package: every relative link in the packed README resolves inside the package`;
- `package: no packed file cites a .claude path`.

Comprehension gate. One unpredictable ≤3-line question: which files npm adds without a `files` entry,
and which file in the tarball the `.gitignore` line `out/` would have removed.

**Phase 3 — the public surface.** Steps:
1. Pin the export names. The list today is: `DrawError EvaluateError InitError LoadError VERIFY_CODES
   VerifyError WasmError buildFrame compile compileLoaded compileProgram compileSource
   createMovebyLangServices decodeHostTable encodeHostTable evaluate hostTableOf init inputPlanOf
   loadWasm parse readInputValues toWasm verify`. The owner may remove names before the pin. A name
   removed after the first publish is a breaking change.
2. `InitError` gets `path` and stops setting `name` (Q6 (a), decision 95). Add the vitest test and
   the scenario row. Update `guide/examples/engines.mjs` and its expected output in
   `test/guide.test.ts`. Mark B2 closed.

Test gate. `npx vitest run test/package.test.ts`, then `npm run check`:
- `package: the export names are the pinned list`;
- `init: a missing using value gives an InitError with path` in `test/compile.test.ts`.

Comprehension gate. One unpredictable ≤3-line question about what the pin catches, for example which
edit in `src/index.ts` turns the test red.

**Phase 4 — the guard and the checklist.** Steps:
1. Add `prepublishOnly`: clean (the build cleans first), build, then `docs:api`, then
   `npm run check` (Q8 (b)). A stale `out/` and a stale `guide/api/` cannot reach the registry.
2. Update `CLAUDE.md` §10: the test table gains the package test.
3. Hand over the owner's checklist below. The agent does none of it.

Test gate. `npx vitest run test/package.test.ts`, then `npm run check`:
- `package: the publish script rebuilds before it checks`.

Comprehension gate. One unpredictable ≤3-line question: what runs on `npm publish`, in which order, and
what stops the publish.

**The owner's checklist (after phase 4).**
1. Check that you own the `@i7r.tech` scope on npm (create the organization if its form accepts
   the dot) and that `@i7r.tech/moveby-lang` is free. Run `npm whoami`. Keep two-factor on.
2. Remove `"private": true`. Commit.
3. Run `npm publish --dry-run` (add `--access public` for a scoped name). Read the file list.
4. Run `npm publish`. Tag the commit `v0.21.0-ywc` (the owner named the version 2026-12-07,
   superseding this plan's `v0.1.0`; a `-ywc` prerelease may want `--tag` on the first publish).
5. Update `guide/installation.md` from "build from a checkout" to `npm install`.
6. Tell moveby: its `moveby-build` plan switches the dependency from the git URL to the version.

## References

| Topic | Source |
|---|---|
| The package layout defect | `.claude/tasks/_index.md`, D21–D23 · `guide/troubleshooting.md`, B1, B2, B5 |
| The `bun` line | commit `3f77e28` · `package.json:10-17` |
| The build and the worker | `package.json` `scripts.build` · `src/index.ts:252` (`new URL('./parse-worker.mjs', import.meta.url)`) · `src/parse-worker.mjs` |
| The type that comes from `esbuild` | `src/webassembly.d.ts:1-7` · `node_modules/esbuild/lib/main.d.ts:712-717` (Tier 3, verified 2026-12-02) |
| The alias | `vitest.config.ts:5-9` |
| `files`, `private`, `exports`, the default ignore of `.gitignore` | npm docs, "package.json" (Tier 2) |
| A scoped package is private by default | npm docs, `npm publish`, `--access` (Tier 2) |
| Provenance needs a public repository | npm docs, "Generating provenance statements" (Tier 2) |
| Node refuses to strip types under `node_modules` | Node.js docs, "Running TypeScript natively" (Tier 2). Measured: `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` on 22.23.5 |
| bun blocks a dependency's install scripts | bun docs, "trustedDependencies" (Tier 2). Measured: with it allowed, `prepare` exits 127 |
| The decisions 22 and 56 | `~/works/interactive-resume/docs/engine-library/10-decisions.md` |
| The answers Q1–Q7 | decisions 90–96 (`~/works/interactive-resume/docs/engine-library/10-decisions.md`) · `publish-package-queue.md` (the round's page) |
| The name rules for a scope | npm docs, "Scope" ("A scope follows the usual rules for package names") · `validate-npm-package-name` source, checked 2026-12-02 (Tier 1) |
| The consumer | `~/works/moveby/.claude/tasks/moveby-build.md`, Q54 |

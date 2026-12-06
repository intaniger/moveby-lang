# Session log — publish-package plan (2026-12-02)

## 1. Initial Prompt

"Please write a plan for setup before publishing `ride` package @/Users/intaniger/works/ride/"

Earlier in the same thread (from a moveby session): "Can I use (c) but the package refers to GitHub repository?", "Can I do similar thing for node?", "I have done added a line to ride.", "If Q54 is `d`, what will happens after I published ride as npm package?"

## 2. What The Agent Understood

The owner wants the package prepared for `npm publish`, and wants a plan, not a build. The plan follows this repository's method (`CLAUDE.md` §3, template). The agent never publishes.

## 3. What The Agent Did

- Read `CLAUDE.md`, the template, the board (D21–D23), `package.json`, `tsconfig.json`, `parse-worker.mjs`.
- Measured in scratch copies (nothing changed here): `npm pack --dry-run` lists 418 files, 84 under `.claude/`, no `out/`; a corrected package of 50 files loads by name on Node 22 and bun, compiles a program 60 deep, and passes `tsc` with `skipLibCheck` off for `bundler` and `nodenext`.
- Found a second defect: a narrow build (`rootDir: "src"`) fails to type-check, because `src/wasm.ts` takes `WebAssembly.Module` from `esbuild`, a transitive dev dependency.
- Wrote `.claude/tasks/publish-package.md` (4 phases, Q1–Q7) and its board row (priority 14, `proposed`).
- Did not check the package name on the npm registry: the check would send the project name outside.

## 4. What The Owner Changed Manually

Before the plan: the `bun` export line in `package.json`, committed and pushed as `3f77e28`.

## 5. The Correct Understanding

Pending the owner's review of the plan and its seven questions.

## 6. Miscommunication

None known.

## 7. Next Steps

1. Answer Q1–Q7 in `.claude/tasks/publish-package.md`. Q1 is a decision for `~/works/interactive-resume/docs/engine-library/10-decisions.md` (decision 56).
2. Fold the answers into the plan (T1, T2). Then T3 is the owner's.
3. Close D21 (and D22 per Q6) on the board when the phases land.

## 8. What Worked

Running each claim in a scratch copy before writing it: the `files` field, the worker path, and the `esbuild` type dependency all came from runs, not from reading.
